// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title MerkleProofSHA256
/// @notice Domain-separated SHA-256 Merkle proof verification using sorted sibling pairs.
/// @dev Leaf hashes are computed off-chain as:
///        leaf = sha256(0x00 || salt_32bytes || canonical_payload_utf8)
///      Internal nodes are computed as:
///        node = sha256(0x01 || min(a, b) || max(a, b))
///      Domain separation (0x00 vs 0x01) prevents second-pre-image attacks where an
///      internal node is presented as a leaf. Unpaired trailing nodes during tree
///      construction must be promoted upward without duplication.
library MerkleProofSHA256 {
    bytes1 internal constant LEAF_PREFIX = 0x00;
    bytes1 internal constant NODE_PREFIX = 0x01;

    /// @notice Computes a domain-separated salted leaf hash.
    /// @dev Intended for off-chain parity checks and unit tests; production clients compute
    ///      leaf hashes locally so raw credential payloads never touch the blockchain.
    function hashLeaf(bytes32 salt, bytes memory canonicalPayload) internal pure returns (bytes32) {
        return sha256(abi.encodePacked(LEAF_PREFIX, salt, canonicalPayload));
    }

    /// @notice Computes the domain-separated parent hash of two child nodes in sorted order.
    function hashPair(bytes32 a, bytes32 b) internal pure returns (bytes32) {
        if (a <= b) {
            return sha256(abi.encodePacked(NODE_PREFIX, a, b));
        }
        return sha256(abi.encodePacked(NODE_PREFIX, b, a));
    }

    /// @notice Recomputes the Merkle root from a leaf and its sibling proof path.
    function processProof(bytes32[] calldata proof, bytes32 leaf)
        internal
        pure
        returns (bytes32 computedHash)
    {
        computedHash = leaf;
        uint256 len = proof.length;
        for (uint256 i = 0; i < len;) {
            computedHash = hashPair(computedHash, proof[i]);
            unchecked {
                ++i;
            }
        }
    }

    /// @notice Returns true if `proof` reconstructs `root` from `leaf`.
    function verify(bytes32[] calldata proof, bytes32 root, bytes32 leaf)
        internal
        pure
        returns (bool)
    {
        return processProof(proof, leaf) == root;
    }
}
