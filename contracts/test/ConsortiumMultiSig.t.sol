// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {ConsortiumMultiSig} from "../src/ConsortiumMultiSig.sol";

contract DummyTarget {
    uint256 public value;

    function setValue(uint256 v) external {
        value = v;
    }

    function alwaysRevert() external pure {
        revert("boom");
    }
}

contract ConsortiumMultiSigTest is Test {
    ConsortiumMultiSig internal multiSig;
    DummyTarget internal target;

    address internal signer0 = makeAddr("signer0");
    address internal signer1 = makeAddr("signer1");
    address internal signer2 = makeAddr("signer2");
    address internal signer3 = makeAddr("signer3");
    address internal outsider = makeAddr("outsider");

    function setUp() public {
        address[] memory signers = new address[](3);
        signers[0] = signer0;
        signers[1] = signer1;
        signers[2] = signer2;

        multiSig = new ConsortiumMultiSig(signers, 2);
        target = new DummyTarget();
    }

    function test_ConstructorValidation() public {
        address[] memory empty = new address[](0);
        vm.expectRevert(ConsortiumMultiSig.InvalidThreshold.selector);
        new ConsortiumMultiSig(empty, 1);

        address[] memory dupes = new address[](2);
        dupes[0] = signer0;
        dupes[1] = signer0;
        vm.expectRevert(ConsortiumMultiSig.DuplicateSigner.selector);
        new ConsortiumMultiSig(dupes, 1);

        address[] memory zero = new address[](1);
        zero[0] = address(0);
        vm.expectRevert(ConsortiumMultiSig.InvalidSigner.selector);
        new ConsortiumMultiSig(zero, 1);

        assertEq(multiSig.getSigners().length, 3);
        assertEq(multiSig.threshold(), 2);
    }

    function test_ProposeApproveExecute_2of3() public {
        bytes memory callData = abi.encodeCall(DummyTarget.setValue, (42));

        vm.prank(signer0);
        uint256 pid = multiSig.propose(address(target), callData, "Set value to 42");
        assertEq(pid, 1);
        assertEq(multiSig.proposalCount(), 1);

        // 1 approval < threshold 2
        vm.prank(signer0);
        vm.expectRevert(ConsortiumMultiSig.ThresholdNotMet.selector);
        multiSig.execute(pid);

        // Second approval reaches threshold
        vm.prank(signer1);
        multiSig.approve(pid);

        vm.prank(signer2);
        multiSig.execute(pid);

        assertEq(target.value(), 42);
        assertTrue(multiSig.getProposal(pid).executed);

        // Replay execution reverts
        vm.prank(signer0);
        vm.expectRevert(ConsortiumMultiSig.ProposalAlreadyExecuted.selector);
        multiSig.execute(pid);
    }

    function test_OutsiderCannotProposeApproveOrExecute() public {
        bytes memory callData = abi.encodeCall(DummyTarget.setValue, (1));

        vm.prank(outsider);
        vm.expectRevert(ConsortiumMultiSig.NotSigner.selector);
        multiSig.propose(address(target), callData, "hack");

        vm.prank(signer0);
        uint256 pid = multiSig.propose(address(target), callData, "legit");

        vm.prank(outsider);
        vm.expectRevert(ConsortiumMultiSig.NotSigner.selector);
        multiSig.approve(pid);

        vm.prank(signer1);
        multiSig.approve(pid);

        vm.prank(outsider);
        vm.expectRevert(ConsortiumMultiSig.NotSigner.selector);
        multiSig.execute(pid);
    }

    function test_DoubleApprovalAndRevokeApproval() public {
        bytes memory callData = abi.encodeCall(DummyTarget.setValue, (7));

        vm.prank(signer0);
        uint256 pid = multiSig.propose(address(target), callData, "Set 7");

        vm.prank(signer0);
        vm.expectRevert(ConsortiumMultiSig.AlreadyApproved.selector);
        multiSig.approve(pid);

        vm.prank(signer1);
        multiSig.approve(pid);
        assertEq(multiSig.getProposal(pid).approvalCount, 2);

        vm.prank(signer1);
        multiSig.revokeApproval(pid);
        assertEq(multiSig.getProposal(pid).approvalCount, 1);

        vm.prank(signer0);
        vm.expectRevert(ConsortiumMultiSig.ThresholdNotMet.selector);
        multiSig.execute(pid);
    }

    function test_ExecutionFailureReverts() public {
        bytes memory callData = abi.encodeCall(DummyTarget.alwaysRevert, ());

        vm.prank(signer0);
        uint256 pid = multiSig.propose(address(target), callData, "will fail");
        vm.prank(signer1);
        multiSig.approve(pid);

        vm.prank(signer0);
        vm.expectRevert();
        multiSig.execute(pid);
    }

    function test_SelfGovernance_AddRemoveChangeThreshold() public {
        // Direct call reverts
        vm.prank(signer0);
        vm.expectRevert(ConsortiumMultiSig.OnlySelf.selector);
        multiSig.addSigner(signer3);

        // Add signer3 via multi-sig
        bytes memory addData = abi.encodeCall(ConsortiumMultiSig.addSigner, (signer3));
        vm.prank(signer0);
        uint256 pid1 = multiSig.propose(address(multiSig), addData, "Add signer3");
        vm.prank(signer1);
        multiSig.approve(pid1);
        vm.prank(signer0);
        multiSig.execute(pid1);

        assertTrue(multiSig.isSigner(signer3));
        assertEq(multiSig.getSigners().length, 4);

        // Change threshold to 3
        bytes memory threshData = abi.encodeCall(ConsortiumMultiSig.changeThreshold, (3));
        vm.prank(signer0);
        uint256 pid2 = multiSig.propose(address(multiSig), threshData, "Threshold -> 3");
        vm.prank(signer3);
        multiSig.approve(pid2);
        vm.prank(signer3);
        multiSig.execute(pid2);

        assertEq(multiSig.threshold(), 3);

        // Remove signer2 (needs 3 approvals now)
        bytes memory remData = abi.encodeCall(ConsortiumMultiSig.removeSigner, (signer2));
        vm.prank(signer0);
        uint256 pid3 = multiSig.propose(address(multiSig), remData, "Remove signer2");
        vm.prank(signer1);
        multiSig.approve(pid3);
        vm.prank(signer3);
        multiSig.approve(pid3);
        vm.prank(signer0);
        multiSig.execute(pid3);

        assertFalse(multiSig.isSigner(signer2));
        assertEq(multiSig.getSigners().length, 3);
    }
}
