// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {MerkleProofSHA256} from "../src/libraries/MerkleProofSHA256.sol";

/// @notice Pure test harness exposing library calls with calldata proofs and building
///         domain-separated SHA-256 Merkle trees using unpaired-node promotion.
contract MerkleHarness {
    function verify(bytes32[] calldata proof, bytes32 root, bytes32 leaf)
        external
        pure
        returns (bool)
    {
        return MerkleProofSHA256.verify(proof, root, leaf);
    }

    function hashLeaf(bytes32 salt, bytes calldata payload) external pure returns (bytes32) {
        return MerkleProofSHA256.hashLeaf(salt, payload);
    }

    function hashPair(bytes32 a, bytes32 b) external pure returns (bytes32) {
        return MerkleProofSHA256.hashPair(a, b);
    }
}

contract MerkleProofSHA256Test is Test {
    MerkleHarness internal harness;

    function setUp() public {
        harness = new MerkleHarness();
    }

    // -------------------------------------------------------------------------
    // Helper: Build tree with odd-node promotion & extract proof for `targetIdx`
    // -------------------------------------------------------------------------

    function _buildRootAndProof(bytes32[] memory leaves, uint256 targetIdx)
        internal
        pure
        returns (bytes32 root, bytes32[] memory proof)
    {
        require(leaves.length > 0 && targetIdx < leaves.length, "invalid input");

        // Upper bound on proof length is ceil(log2(n)) <= 32
        bytes32[] memory tmpProof = new bytes32[](32);
        uint256 proofLen = 0;

        bytes32[] memory level = leaves;
        uint256 idx = targetIdx;

        while (level.length > 1) {
            uint256 nextLen = (level.length + 1) / 2;
            bytes32[] memory nextLevel = new bytes32[](nextLen);

            for (uint256 i = 0; i < level.length; i += 2) {
                if (i + 1 < level.length) {
                    if (i == idx) {
                        tmpProof[proofLen++] = level[i + 1];
                    } else if (i + 1 == idx) {
                        tmpProof[proofLen++] = level[i];
                    }
                    nextLevel[i / 2] = MerkleProofSHA256.hashPair(level[i], level[i + 1]);
                } else {
                    // Promote lone trailing node without duplication (prevents CVE-2012-2459)
                    nextLevel[i / 2] = level[i];
                }
            }

            idx = idx / 2;
            level = nextLevel;
        }

        root = level[0];
        proof = new bytes32[](proofLen);
        for (uint256 i = 0; i < proofLen; ++i) {
            proof[i] = tmpProof[i];
        }
    }

    function _makeLeaves(uint256 count) internal view returns (bytes32[] memory leaves) {
        leaves = new bytes32[](count);
        for (uint256 i = 0; i < count; ++i) {
            bytes32 salt = sha256(abi.encodePacked("salt-", i));
            bytes memory payload =
                abi.encodePacked('{"id":"urn:uuid:', vm.toString(i), '","award":"MSc CS"}');
            leaves[i] = harness.hashLeaf(salt, payload);
        }
    }

    // -------------------------------------------------------------------------
    // Tests
    // -------------------------------------------------------------------------

    function test_SingleCredentialBatch() public view {
        bytes32[] memory leaves = _makeLeaves(1);
        (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, 0);

        assertEq(root, leaves[0]);
        assertEq(proof.length, 0);
        assertTrue(harness.verify(proof, root, leaves[0]));
        assertFalse(harness.verify(proof, root, bytes32(uint256(12345))));
    }

    function test_TwoCredentialBatch() public view {
        bytes32[] memory leaves = _makeLeaves(2);
        for (uint256 i = 0; i < 2; ++i) {
            (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, i);
            assertEq(proof.length, 1);
            assertTrue(harness.verify(proof, root, leaves[i]));
        }
    }

    function test_ThreeCredentialBatch_OddPromotion() public view {
        bytes32[] memory leaves = _makeLeaves(3);

        // Leaf 0 & 1 have depth 2; promoted leaf 2 has depth 1
        (bytes32 root0, bytes32[] memory proof0) = _buildRootAndProof(leaves, 0);
        (bytes32 root1, bytes32[] memory proof1) = _buildRootAndProof(leaves, 1);
        (bytes32 root2, bytes32[] memory proof2) = _buildRootAndProof(leaves, 2);

        assertEq(root0, root1);
        assertEq(root1, root2);
        assertEq(proof0.length, 2);
        assertEq(proof1.length, 2);
        assertEq(proof2.length, 1);

        assertTrue(harness.verify(proof0, root0, leaves[0]));
        assertTrue(harness.verify(proof1, root1, leaves[1]));
        assertTrue(harness.verify(proof2, root2, leaves[2]));
    }

    function test_BatchOf16_ExactProofLength4() public view {
        bytes32[] memory leaves = _makeLeaves(16);
        (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, 9);

        assertEq(proof.length, 4);
        assertTrue(harness.verify(proof, root, leaves[9]));
    }

    function test_BatchOf1024_ExactProofLength10() public view {
        bytes32[] memory leaves = _makeLeaves(1024);
        (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, 777);

        assertEq(proof.length, 10);
        assertTrue(harness.verify(proof, root, leaves[777]));
    }

    function test_TamperedPayloadFails() public view {
        bytes32[] memory leaves = _makeLeaves(16);
        (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, 5);

        bytes32 salt5 = sha256(abi.encodePacked("salt-", uint256(5)));
        bytes32 tamperedLeaf =
            harness.hashLeaf(salt5, '{"id":"urn:uuid:5","award":"PhD CS"}');

        assertFalse(harness.verify(proof, root, tamperedLeaf));
    }

    function test_TamperedSiblingProofFails() public view {
        bytes32[] memory leaves = _makeLeaves(16);
        (bytes32 root, bytes32[] memory proof) = _buildRootAndProof(leaves, 3);

        proof[1] = bytes32(uint256(proof[1]) ^ 1);
        assertFalse(harness.verify(proof, root, leaves[3]));
    }

    function test_DomainSeparationPreventsSecondPreimageAttack() public view {
        // Suppose an attacker tries to present the concatenated two child leaves as a single
        // credential payload so that hashLeaf == hashPair(a, b). Because hashLeaf prefixes 0x00
        // and hashPair prefixes 0x01, even if salt == min(a, b) and payload == max(a, b),
        // the hashes MUST differ.
        bytes32 a = sha256("leaf-a");
        bytes32 b = sha256("leaf-b");
        (bytes32 lo, bytes32 hi) = a <= b ? (a, b) : (b, a);

        bytes32 internalNode = harness.hashPair(a, b);
        bytes32 forgedLeaf = harness.hashLeaf(lo, abi.encodePacked(hi));

        assertTrue(internalNode != forgedLeaf);
    }
}
