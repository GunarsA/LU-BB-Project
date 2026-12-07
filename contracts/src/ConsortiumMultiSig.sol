// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @title ConsortiumMultiSig
/// @notice Lightweight k-of-n multi-signature administrator for the academic credential consortium.
/// @dev Enforces multi-party governance over Tier-1 national accreditation authorities and
///      emergency registry pause, avoiding any single point of administrative control.
contract ConsortiumMultiSig {
    struct Proposal {
        address target;
        bytes data;
        string description;
        uint256 approvalCount;
        bool executed;
    }

    mapping(address => bool) public isSigner;
    address[] private _signers;
    uint256 public threshold;

    uint256 public nextProposalId = 1;
    mapping(uint256 => Proposal) private _proposals;
    mapping(uint256 => mapping(address => bool)) public approvedBy;

    event ProposalCreated(
        uint256 indexed proposalId,
        address indexed proposer,
        address indexed target,
        string description
    );
    event ProposalApproved(uint256 indexed proposalId, address indexed signer, uint256 approvalCount);
    event ApprovalRevoked(uint256 indexed proposalId, address indexed signer, uint256 approvalCount);
    event ProposalExecuted(uint256 indexed proposalId, address indexed executor, address indexed target);
    event SignerAdded(address indexed signer);
    event SignerRemoved(address indexed signer);
    event ThresholdChanged(uint256 newThreshold);

    error NotSigner();
    error OnlySelf();
    error InvalidTarget();
    error InvalidSigner();
    error DuplicateSigner();
    error InvalidThreshold();
    error ProposalNotFound();
    error ProposalAlreadyExecuted();
    error AlreadyApproved();
    error NotApproved();
    error ThresholdNotMet();
    error ExecutionFailed(bytes returnData);

    modifier onlySigner() {
        if (!isSigner[msg.sender]) revert NotSigner();
        _;
    }

    modifier onlySelf() {
        if (msg.sender != address(this)) revert OnlySelf();
        _;
    }

    constructor(address[] memory initialSigners, uint256 initialThreshold) {
        uint256 len = initialSigners.length;
        if (len == 0 || initialThreshold == 0 || initialThreshold > len) {
            revert InvalidThreshold();
        }

        for (uint256 i = 0; i < len;) {
            address signer = initialSigners[i];
            if (signer == address(0)) revert InvalidSigner();
            if (isSigner[signer]) revert DuplicateSigner();
            isSigner[signer] = true;
            _signers.push(signer);
            emit SignerAdded(signer);
            unchecked {
                ++i;
            }
        }

        threshold = initialThreshold;
        emit ThresholdChanged(initialThreshold);
    }

    /// @notice Creates a new governance proposal and records the proposer's approval.
    function propose(address target, bytes calldata data, string calldata description)
        external
        onlySigner
        returns (uint256 proposalId)
    {
        if (target == address(0)) revert InvalidTarget();

        proposalId = nextProposalId++;
        Proposal storage p = _proposals[proposalId];
        p.target = target;
        p.data = data;
        p.description = description;
        p.approvalCount = 1;

        approvedBy[proposalId][msg.sender] = true;

        emit ProposalCreated(proposalId, msg.sender, target, description);
        emit ProposalApproved(proposalId, msg.sender, 1);
    }

    /// @notice Approves an existing unexecuted proposal.
    function approve(uint256 proposalId) external onlySigner {
        Proposal storage p = _proposals[proposalId];
        if (p.target == address(0)) revert ProposalNotFound();
        if (p.executed) revert ProposalAlreadyExecuted();
        if (approvedBy[proposalId][msg.sender]) revert AlreadyApproved();

        approvedBy[proposalId][msg.sender] = true;
        uint256 newCount = ++p.approvalCount;

        emit ProposalApproved(proposalId, msg.sender, newCount);
    }

    /// @notice Revokes the caller's approval on an unexecuted proposal.
    function revokeApproval(uint256 proposalId) external onlySigner {
        Proposal storage p = _proposals[proposalId];
        if (p.target == address(0)) revert ProposalNotFound();
        if (p.executed) revert ProposalAlreadyExecuted();
        if (!approvedBy[proposalId][msg.sender]) revert NotApproved();

        approvedBy[proposalId][msg.sender] = false;
        uint256 newCount = --p.approvalCount;

        emit ApprovalRevoked(proposalId, msg.sender, newCount);
    }

    /// @notice Executes a proposal once its approval count reaches `threshold`.
    function execute(uint256 proposalId) external onlySigner {
        Proposal storage p = _proposals[proposalId];
        if (p.target == address(0)) revert ProposalNotFound();
        if (p.executed) revert ProposalAlreadyExecuted();
        if (p.approvalCount < threshold) revert ThresholdNotMet();

        // Checks-Effects-Interactions: mark executed before external call
        p.executed = true;

        (bool ok, bytes memory returnData) = p.target.call(p.data);
        if (!ok) revert ExecutionFailed(returnData);

        emit ProposalExecuted(proposalId, msg.sender, p.target);
    }

    /// @notice Adds a new consortium signer (only callable via an executed proposal).
    function addSigner(address signer) external onlySelf {
        if (signer == address(0)) revert InvalidSigner();
        if (isSigner[signer]) revert DuplicateSigner();

        isSigner[signer] = true;
        _signers.push(signer);
        emit SignerAdded(signer);
    }

    /// @notice Removes an existing consortium signer (only callable via an executed proposal).
    function removeSigner(address signer) external onlySelf {
        if (!isSigner[signer]) revert InvalidSigner();
        uint256 len = _signers.length;
        if (len - 1 < threshold || len <= 1) revert InvalidThreshold();

        isSigner[signer] = false;
        for (uint256 i = 0; i < len;) {
            if (_signers[i] == signer) {
                _signers[i] = _signers[len - 1];
                _signers.pop();
                break;
            }
            unchecked {
                ++i;
            }
        }
        emit SignerRemoved(signer);
    }

    /// @notice Updates the approval threshold (only callable via an executed proposal).
    function changeThreshold(uint256 newThreshold) external onlySelf {
        if (newThreshold == 0 || newThreshold > _signers.length) revert InvalidThreshold();
        threshold = newThreshold;
        emit ThresholdChanged(newThreshold);
    }

    function getSigners() external view returns (address[] memory) {
        return _signers;
    }

    function getProposal(uint256 proposalId) external view returns (Proposal memory) {
        if (_proposals[proposalId].target == address(0)) revert ProposalNotFound();
        return _proposals[proposalId];
    }

    function proposalCount() external view returns (uint256) {
        return nextProposalId - 1;
    }
}
