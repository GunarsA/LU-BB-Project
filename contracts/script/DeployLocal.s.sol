// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {ConsortiumMultiSig} from "../src/ConsortiumMultiSig.sol";
import {CredentialRegistry} from "../src/CredentialRegistry.sol";

/// @title DeployLocalScript
/// @notice Deploys ConsortiumMultiSig + CredentialRegistry onto local Anvil and seeds
///         deterministic demo roles (2-of-3 consortium signers, LV & LT accreditation
///         authorities, LU, RTU, VU) then exports addresses to JSON for Phases 2 & 3.
contract DeployLocalScript is Script {
    string internal constant ANVIL_MNEMONIC =
        "test test test test test test test test test test test junk";

    struct SeedContext {
        address multiSig;
        address registry;
        address signer0;
        address signer1;
        address signer2;
        address authLv;
        address authLt;
        address luKey;
        address rtuKey;
        address vuKey;
        address luBackupKey;
        address outsider;
        uint256 luId;
        uint256 rtuId;
        uint256 vuId;
    }

    function run() external {
        SeedContext memory ctx;
        ctx.signer0 = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 0));
        ctx.signer1 = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 1));
        ctx.signer2 = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 2));
        ctx.authLv = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 3));
        ctx.authLt = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 4));
        ctx.luKey = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 5));
        ctx.rtuKey = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 6));
        ctx.vuKey = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 7));
        ctx.luBackupKey = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 8));
        ctx.outsider = vm.addr(vm.deriveKey(ANVIL_MNEMONIC, 9));

        address[] memory signers = new address[](3);
        signers[0] = ctx.signer0;
        signers[1] = ctx.signer1;
        signers[2] = ctx.signer2;

        // 1. Deploy MultiSig + Registry and propose LV & LT authorities as Signer 0
        vm.startBroadcast(vm.deriveKey(ANVIL_MNEMONIC, 0));
        ConsortiumMultiSig multiSig = new ConsortiumMultiSig(signers, 2);
        CredentialRegistry registry = new CredentialRegistry(address(multiSig));

        uint256 pidLv = multiSig.propose(
            address(registry),
            abi.encodeCall(
                CredentialRegistry.registerAuthority,
                (ctx.authLv, bytes2("LV"), "Academic Information Centre (AIC)")
            ),
            "Register Latvian Accreditation Authority (AIC)"
        );
        uint256 pidLt = multiSig.propose(
            address(registry),
            abi.encodeCall(
                CredentialRegistry.registerAuthority,
                (ctx.authLt, bytes2("LT"), "Centre for Quality Assessment in Higher Education (SKVC)")
            ),
            "Register Lithuanian Accreditation Authority (SKVC)"
        );
        vm.stopBroadcast();

        ctx.multiSig = address(multiSig);
        ctx.registry = address(registry);

        // 2. Approve and execute both proposals as Signer 1 (2-of-3 threshold met)
        vm.startBroadcast(vm.deriveKey(ANVIL_MNEMONIC, 1));
        multiSig.approve(pidLv);
        multiSig.execute(pidLv);
        multiSig.approve(pidLt);
        multiSig.execute(pidLt);
        vm.stopBroadcast();

        // 3. Register Latvian universities via AIC
        vm.startBroadcast(vm.deriveKey(ANVIL_MNEMONIC, 3));
        ctx.luId = registry.registerInstitution(ctx.luKey, "University of Latvia");
        ctx.rtuId = registry.registerInstitution(ctx.rtuKey, "Riga Technical University");
        vm.stopBroadcast();

        // 4. Register Lithuanian university via SKVC
        vm.startBroadcast(vm.deriveKey(ANVIL_MNEMONIC, 4));
        ctx.vuId = registry.registerInstitution(ctx.vuKey, "Vilnius University");
        vm.stopBroadcast();

        _writeManifest(ctx);
    }

    function _writeManifest(SeedContext memory ctx) internal {
        string memory rootKey = "deployment";
        vm.serializeUint(rootKey, "chainId", block.chainid);
        vm.serializeAddress(rootKey, "consortiumMultiSig", ctx.multiSig);
        vm.serializeAddress(rootKey, "credentialRegistry", ctx.registry);
        vm.serializeAddress(rootKey, "signer0", ctx.signer0);
        vm.serializeAddress(rootKey, "signer1", ctx.signer1);
        vm.serializeAddress(rootKey, "signer2", ctx.signer2);
        vm.serializeAddress(rootKey, "authorityLV", ctx.authLv);
        vm.serializeAddress(rootKey, "authorityLT", ctx.authLt);
        vm.serializeAddress(rootKey, "universityOfLatviaKey", ctx.luKey);
        vm.serializeUint(rootKey, "universityOfLatviaId", ctx.luId);
        vm.serializeAddress(rootKey, "rigaTechnicalUniversityKey", ctx.rtuKey);
        vm.serializeUint(rootKey, "rigaTechnicalUniversityId", ctx.rtuId);
        vm.serializeAddress(rootKey, "vilniusUniversityKey", ctx.vuKey);
        vm.serializeUint(rootKey, "vilniusUniversityId", ctx.vuId);
        vm.serializeAddress(rootKey, "luBackupKey", ctx.luBackupKey);
        string memory json = vm.serializeAddress(rootKey, "outsider", ctx.outsider);

        string memory outPath = vm.envOr("DEPLOYMENTS_OUT", string("/deployments/local.json"));
        vm.writeJson(json, outPath);

        console2.log("ConsortiumMultiSig:", ctx.multiSig);
        console2.log("CredentialRegistry:", ctx.registry);
        console2.log("Deployment manifest written to:", outPath);
    }
}
