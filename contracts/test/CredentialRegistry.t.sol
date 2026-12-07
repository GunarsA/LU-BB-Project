// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {ConsortiumMultiSig} from "../src/ConsortiumMultiSig.sol";
import {CredentialRegistry} from "../src/CredentialRegistry.sol";
import {MerkleProofSHA256} from "../src/libraries/MerkleProofSHA256.sol";

contract CredentialRegistryTest is Test {
    ConsortiumMultiSig internal multiSig;
    CredentialRegistry internal registry;

    address internal signer0 = makeAddr("signer0");
    address internal signer1 = makeAddr("signer1");
    address internal signer2 = makeAddr("signer2");

    address internal authorityLV = makeAddr("AIC_Latvia");
    address internal authorityLT = makeAddr("SKVC_Lithuania");

    address internal luKey1 = makeAddr("LU_Key1");
    address internal luKey2 = makeAddr("LU_Key2");
    address internal rtuKey = makeAddr("RTU_Key");
    address internal vuKey = makeAddr("VU_Key");
    address internal attacker = makeAddr("attacker");

    uint256 internal luId;
    uint256 internal rtuId;
    uint256 internal vuId;

    function setUp() public {
        vm.warp(1_760_000_000); // deterministic timestamp

        address[] memory signers = new address[](3);
        signers[0] = signer0;
        signers[1] = signer1;
        signers[2] = signer2;

        multiSig = new ConsortiumMultiSig(signers, 2);
        registry = new CredentialRegistry(address(multiSig));

        // Register LV and LT national accreditation authorities via 2-of-3 multi-sig
        _execMultiSig(
            abi.encodeCall(
                CredentialRegistry.registerAuthority,
                (authorityLV, bytes2("LV"), "Academic Information Centre (AIC)")
            ),
            "Register AIC Latvia"
        );
        _execMultiSig(
            abi.encodeCall(
                CredentialRegistry.registerAuthority,
                (authorityLT, bytes2("LT"), "Centre for Quality Assessment in Higher Education (SKVC)")
            ),
            "Register SKVC Lithuania"
        );

        // Register universities under their respective country authorities
        vm.prank(authorityLV);
        luId = registry.registerInstitution(luKey1, "University of Latvia");

        vm.prank(authorityLV);
        rtuId = registry.registerInstitution(rtuKey, "Riga Technical University");

        vm.prank(authorityLT);
        vuId = registry.registerInstitution(vuKey, "Vilnius University");
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    function _execMultiSig(bytes memory callData, string memory desc) internal {
        vm.prank(signer0);
        uint256 pid = multiSig.propose(address(registry), callData, desc);
        vm.prank(signer1);
        multiSig.approve(pid);
        vm.prank(signer0);
        multiSig.execute(pid);
    }

    function _makeSampleBatch(uint256 count)
        internal
        pure
        returns (bytes32[] memory leaves, bytes32 root)
    {
        leaves = new bytes32[](count);
        for (uint256 i = 0; i < count; ++i) {
            bytes32 salt = sha256(abi.encodePacked("batch-salt-", i));
            bytes memory payload = abi.encodePacked("credential-payload-", i);
            leaves[i] = MerkleProofSHA256.hashLeaf(salt, payload);
        }
        (root,) = _rootAndProof(leaves, 0);
    }

    function _rootAndProof(bytes32[] memory leaves, uint256 targetIdx)
        internal
        pure
        returns (bytes32 root, bytes32[] memory proof)
    {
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

    // -------------------------------------------------------------------------
    // 1. Governance & Country-Scope Enforcement
    // -------------------------------------------------------------------------

    function test_OnlyConsortiumMultiSigCanManageAuthorities() public {
        vm.prank(attacker);
        vm.expectRevert(CredentialRegistry.OnlyConsortiumAdmin.selector);
        registry.registerAuthority(attacker, bytes2("EE"), "Fake Authority");

        vm.prank(authorityLV);
        vm.expectRevert(CredentialRegistry.OnlyConsortiumAdmin.selector);
        registry.suspendAuthority(authorityLT);
    }

    function test_CountryScopeEnforcedAcrossAllAuthorityOperations() public {
        // LV authority CANNOT rotate, suspend, or reinstate LT university (VU)
        vm.startPrank(authorityLV);

        vm.expectRevert(
            abi.encodeWithSelector(
                CredentialRegistry.CountryScopeMismatch.selector, bytes2("LV"), bytes2("LT")
            )
        );
        registry.rotateInstitutionKey(vuId, makeAddr("hijackKey"));

        vm.expectRevert(
            abi.encodeWithSelector(
                CredentialRegistry.CountryScopeMismatch.selector, bytes2("LV"), bytes2("LT")
            )
        );
        registry.suspendInstitution(vuId);

        vm.stopPrank();

        // Anchor a VU batch and confirm LV authority cannot invalidate it
        (, bytes32 vuRoot) = _makeSampleBatch(4);
        vm.prank(vuKey);
        uint256 vuBatchId = registry.registerBatch(vuRoot, 4, "ipfs://vu-2026");

        vm.prank(authorityLV);
        vm.expectRevert(
            abi.encodeWithSelector(
                CredentialRegistry.CountryScopeMismatch.selector, bytes2("LV"), bytes2("LT")
            )
        );
        registry.invalidateBatch(vuBatchId, "cross-border attempt");
    }

    function test_SuspendedAuthorityCannotRegisterInstitutions() public {
        _execMultiSig(
            abi.encodeCall(CredentialRegistry.suspendAuthority, (authorityLT)),
            "Suspend SKVC"
        );

        vm.prank(authorityLT);
        vm.expectRevert(CredentialRegistry.OnlyActiveAuthority.selector);
        registry.registerInstitution(makeAddr("ktuKey"), "KTU");

        _execMultiSig(
            abi.encodeCall(CredentialRegistry.reinstateAuthority, (authorityLT)),
            "Reinstate SKVC"
        );

        vm.prank(authorityLT);
        uint256 ktuId = registry.registerInstitution(makeAddr("ktuKey"), "KTU");
        assertEq(ktuId, 4);
    }

    // -------------------------------------------------------------------------
    // 2. Batch Anchoring & Public Verification
    // -------------------------------------------------------------------------

    function test_AnchorAndVerifyValidAlteredAndMissing() public {
        (bytes32[] memory leaves, bytes32 root) = _makeSampleBatch(16);
        (, bytes32[] memory proof3) = _rootAndProof(leaves, 3);

        vm.prank(luKey1);
        uint256 batchId = registry.registerBatch(root, 16, "cohort:LU-2026-CS");
        assertEq(batchId, 1);

        // Valid credential
        CredentialRegistry.VerificationResult memory res =
            registry.verifyCredential(batchId, leaves[3], proof3);
        assertTrue(res.valid);
        assertEq(uint8(res.status), uint8(CredentialRegistry.VerificationStatus.Valid));
        assertEq(res.institutionId, luId);
        assertEq(res.countryCode, bytes2("LV"));
        assertTrue(res.institutionCurrentlyActive);
        assertEq(res.anchoredAt, uint64(block.timestamp));
        assertEq(res.revokedAt, 0);

        // Altered credential leaf
        CredentialRegistry.VerificationResult memory altered =
            registry.verifyCredential(batchId, sha256("tampered"), proof3);
        assertFalse(altered.valid);
        assertEq(uint8(altered.status), uint8(CredentialRegistry.VerificationStatus.InvalidProof));

        // Non-existent batch
        CredentialRegistry.VerificationResult memory missing =
            registry.verifyCredential(999, leaves[3], proof3);
        assertFalse(missing.valid);
        assertEq(uint8(missing.status), uint8(CredentialRegistry.VerificationStatus.BatchNotFound));
    }

    function test_RootPassedAsLeafOnMultiCredentialBatchRejected() public {
        (, bytes32 root) = _makeSampleBatch(4);
        vm.prank(luKey1);
        uint256 batchId = registry.registerBatch(root, 4, "cohort:LU-2026");

        bytes32[] memory emptyProof = new bytes32[](0);
        CredentialRegistry.VerificationResult memory res =
            registry.verifyCredential(batchId, root, emptyProof);

        assertFalse(res.valid);
        assertEq(uint8(res.status), uint8(CredentialRegistry.VerificationStatus.InvalidProof));
    }

    function test_UnauthorizedIssuerCannotAnchorBatch() public {
        (, bytes32 root) = _makeSampleBatch(4);

        vm.prank(attacker);
        vm.expectRevert(CredentialRegistry.UnauthorizedIssuer.selector);
        registry.registerBatch(root, 4, "fake-batch");
    }

    // -------------------------------------------------------------------------
    // 3. Scoped Salted Revocation
    // -------------------------------------------------------------------------

    function test_RevocationAndCrossUniversityRestriction() public {
        (bytes32[] memory leaves, bytes32 root) = _makeSampleBatch(8);
        (, bytes32[] memory proof2) = _rootAndProof(leaves, 2);
        (, bytes32[] memory proof5) = _rootAndProof(leaves, 5);

        vm.prank(luKey1);
        uint256 batchId = registry.registerBatch(root, 8, "cohort:LU-2026");
        uint64 anchoredTs = uint64(block.timestamp);

        // RTU CANNOT revoke a credential from LU's batch
        vm.prank(rtuKey);
        vm.expectRevert(CredentialRegistry.ForbiddenBatchAccess.selector);
        registry.revokeCredential(batchId, leaves[2]);

        // LU revokes leaf 2 at a later timestamp
        vm.warp(anchoredTs + 1 days);
        vm.prank(luKey1);
        registry.revokeCredential(batchId, leaves[2]);

        // Double revocation reverts
        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.AlreadyRevoked.selector);
        registry.revokeCredential(batchId, leaves[2]);

        // Leaf 2 returns Revoked while preserving original anchoredAt timestamp
        CredentialRegistry.VerificationResult memory revokedRes =
            registry.verifyCredential(batchId, leaves[2], proof2);
        assertFalse(revokedRes.valid);
        assertEq(uint8(revokedRes.status), uint8(CredentialRegistry.VerificationStatus.Revoked));
        assertEq(revokedRes.anchoredAt, anchoredTs);
        assertEq(revokedRes.revokedAt, anchoredTs + 1 days);

        // Unrevoked sibling leaf 5 remains Valid
        CredentialRegistry.VerificationResult memory validRes =
            registry.verifyCredential(batchId, leaves[5], proof5);
        assertTrue(validRes.valid);
    }

    function test_BatchRevocation() public {
        (bytes32[] memory leaves, bytes32 root) = _makeSampleBatch(4);
        (, bytes32[] memory proof0) = _rootAndProof(leaves, 0);
        (, bytes32[] memory proof1) = _rootAndProof(leaves, 1);

        vm.prank(luKey1);
        uint256 batchId = registry.registerBatch(root, 4, "cohort:LU-2026");

        bytes32[] memory toRevoke = new bytes32[](2);
        toRevoke[0] = leaves[0];
        toRevoke[1] = leaves[1];

        vm.prank(luKey1);
        registry.revokeCredentialsBatch(batchId, toRevoke);

        assertFalse(registry.verifyCredential(batchId, leaves[0], proof0).valid);
        assertFalse(registry.verifyCredential(batchId, leaves[1], proof1).valid);
    }

    // -------------------------------------------------------------------------
    // 4. Key Rotation & Suspension (Stolen-Key Protection)
    // -------------------------------------------------------------------------

    function test_KeyRotationPreservesHistoryAndTransfersRevocationControl() public {
        (bytes32[] memory leaves, bytes32 root1) = _makeSampleBatch(8);
        (, bytes32[] memory proof0) = _rootAndProof(leaves, 0);
        (, bytes32[] memory proof1) = _rootAndProof(leaves, 1);

        vm.prank(luKey1);
        uint256 batch1 = registry.registerBatch(root1, 8, "cohort:LU-2025");

        // AIC rotates LU's key K1 -> K2
        vm.prank(authorityLV);
        registry.rotateInstitutionKey(luId, luKey2);

        // Old key K1 immediately loses both issuance and revocation rights
        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.UnauthorizedIssuer.selector);
        registry.registerBatch(root1, 8, "stale-key");

        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.UnauthorizedIssuer.selector);
        registry.revokeCredential(batch1, leaves[0]);

        // Historical credentials from K1 remain Valid
        assertTrue(registry.verifyCredential(batch1, leaves[0], proof0).valid);

        // New key K2 can anchor new batches AND revoke credentials from K1's earlier batch
        vm.prank(luKey2);
        uint256 batch2 = registry.registerBatch(root1, 8, "cohort:LU-2026");
        assertEq(batch2, 2);

        vm.prank(luKey2);
        registry.revokeCredential(batch1, leaves[1]);

        assertFalse(registry.verifyCredential(batch1, leaves[1], proof1).valid);
        assertTrue(registry.verifyCredential(batch1, leaves[0], proof0).valid);
    }

    function test_SuspendedInstitutionBlockedFromIssuingAndRevoking_ButHistoryStaysValid() public {
        (bytes32[] memory leaves, bytes32 root) = _makeSampleBatch(8);
        (, bytes32[] memory proof0) = _rootAndProof(leaves, 0);
        (, bytes32[] memory proof1) = _rootAndProof(leaves, 1);

        vm.prank(luKey1);
        uint256 batchId = registry.registerBatch(root, 8, "cohort:LU-2026");

        // Active institution: authority cannot bypass and revoke credentials directly
        vm.prank(authorityLV);
        vm.expectRevert(CredentialRegistry.InstitutionStillActive.selector);
        registry.authorityRevokeCredential(batchId, leaves[1]);

        // AIC suspends LU (e.g., key compromise suspected)
        vm.prank(authorityLV);
        registry.suspendInstitution(luId);

        // Suspended key CANNOT anchor new batches
        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.InstitutionSuspendedError.selector);
        registry.registerBatch(root, 8, "after-suspension");

        // Suspended key CANNOT grief graduates by revoking historical diplomas
        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.InstitutionSuspendedError.selector);
        registry.revokeCredential(batchId, leaves[0]);

        // Pre-suspension credentials remain Valid, with institutionCurrentlyActive == false
        CredentialRegistry.VerificationResult memory res =
            registry.verifyCredential(batchId, leaves[0], proof0);
        assertTrue(res.valid);
        assertFalse(res.institutionCurrentlyActive);

        // Country-scoped authority CAN revoke a specific fraudulent diploma while LU is suspended
        vm.prank(authorityLV);
        registry.authorityRevokeCredential(batchId, leaves[1]);

        CredentialRegistry.VerificationResult memory rev =
            registry.verifyCredential(batchId, leaves[1], proof1);
        assertFalse(rev.valid);
        assertEq(uint8(rev.status), uint8(CredentialRegistry.VerificationStatus.Revoked));

        // Cross-country authority (LT) still cannot revoke suspended LV institution's credential
        vm.prank(authorityLT);
        vm.expectRevert(
            abi.encodeWithSelector(
                CredentialRegistry.CountryScopeMismatch.selector, bytes2("LT"), bytes2("LV")
            )
        );
        registry.authorityRevokeCredential(batchId, leaves[0]);
    }

    // -------------------------------------------------------------------------
    // 5. Emergency Batch Invalidation & Data Act Art. 36 Pause
    // -------------------------------------------------------------------------

    function test_EmergencyBatchInvalidationAndPausePreservesReads() public {
        (bytes32[] memory leaves, bytes32 root) = _makeSampleBatch(4);
        (, bytes32[] memory proof0) = _rootAndProof(leaves, 0);

        vm.prank(luKey1);
        uint256 goodBatch = registry.registerBatch(root, 4, "cohort:good");

        vm.prank(luKey1);
        uint256 badBatch = registry.registerBatch(root, 4, "cohort:compromised");

        // Consortium pauses writes (Data Act Art. 36 safe interruption)
        _execMultiSig(abi.encodeCall(CredentialRegistry.setPaused, (true)), "Emergency pause");

        // Writes revert while paused
        vm.prank(luKey1);
        vm.expectRevert(CredentialRegistry.RegistryIsPaused.selector);
        registry.registerBatch(root, 4, "blocked-by-pause");

        // Read-only verification still works while paused
        assertTrue(registry.verifyCredential(goodBatch, leaves[0], proof0).valid);

        // AIC can still invalidate compromised batch during emergency pause
        vm.prank(authorityLV);
        registry.invalidateBatch(badBatch, "Compromised key used before detection");

        CredentialRegistry.VerificationResult memory inv =
            registry.verifyCredential(badBatch, leaves[0], proof0);
        assertFalse(inv.valid);
        assertEq(
            uint8(inv.status), uint8(CredentialRegistry.VerificationStatus.BatchInvalidated)
        );

        // Unpause restores writes
        _execMultiSig(abi.encodeCall(CredentialRegistry.setPaused, (false)), "Resume operations");
        vm.prank(luKey1);
        uint256 resumedBatch = registry.registerBatch(root, 4, "cohort:resumed");
        assertEq(resumedBatch, 3);
    }
}
