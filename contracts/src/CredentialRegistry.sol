// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {MerkleProofSHA256} from "./libraries/MerkleProofSHA256.sol";

/// @title CredentialRegistry
/// @notice Hierarchical, country-scoped academic credential anchoring and revocation registry.
/// @dev Architecture:
///      - Tier 0 (Consortium Admin): k-of-n multi-sig that registers/suspends national
///        accreditation authorities and controls emergency write pause (Data Act Art. 36).
///      - Tier 1 (Accreditation Authorities): Country-scoped national bodies (e.g., Latvia AIC)
///        that register, rotate keys for, and suspend institutions strictly within their country.
///      - Tier 2 (Institutions): Universities identified by a stable `institutionId` with a
///        rotatable `activeKey`. Active institutions anchor batch Merkle roots and revoke
///        salted credential hashes in their own batches.
///      - Privacy: Only batch Merkle roots and salted revocation hashes touch the ledger.
///      - Stolen-Key Protection: Suspended institutions cannot issue new batches OR revoke
///        credentials; their country's active Accreditation Authority can revoke credentials
///        of a suspended institution or invalidate a compromised batch. Pre-suspension batches
///        remain verifiable so graduates are not penalized for a later key compromise.
contract CredentialRegistry {
    enum VerificationStatus {
        Valid,
        BatchNotFound,
        BatchInvalidated,
        InvalidProof,
        Revoked
    }

    struct AccreditationAuthority {
        bytes2 countryCode;
        string name;
        bool active;
        uint64 registeredAt;
        uint64 suspendedAt;
    }

    struct Institution {
        uint256 id;
        bytes2 countryCode;
        address accreditedBy;
        address activeKey;
        string name;
        bool active;
        uint64 registeredAt;
        uint64 suspendedAt;
    }

    struct BatchRecord {
        uint256 batchId;
        uint256 institutionId;
        address anchoredByKey;
        bytes32 merkleRoot;
        uint64 anchoredAt;
        uint32 credentialCount;
        bool invalidated;
        uint64 invalidatedAt;
        string invalidationReason;
        string metadataUri;
    }

    struct VerificationResult {
        bool valid;
        VerificationStatus status;
        uint256 institutionId;
        string institutionName;
        bytes2 countryCode;
        bool institutionCurrentlyActive;
        uint64 anchoredAt;
        uint64 revokedAt;
    }

    address public immutable consortiumAdmin;
    bool public paused;

    uint256 public nextInstitutionId = 1;
    uint256 public nextBatchId = 1;

    mapping(address => AccreditationAuthority) private _authorities;
    address[] private _authorityList;

    mapping(uint256 => Institution) private _institutions;
    mapping(address => uint256) public keyToInstitutionId;

    mapping(uint256 => BatchRecord) private _batches;
    mapping(uint256 => uint256[]) private _institutionBatchIds;

    /// @notice batchId => saltedLeafHash => revocation timestamp (0 = not revoked)
    mapping(uint256 => mapping(bytes32 => uint64)) public revokedAt;

    event RegistryPaused(bool paused, address indexed admin);
    event AuthorityRegistered(
        address indexed authority, bytes2 indexed countryCode, string name, uint64 registeredAt
    );
    event AuthoritySuspended(address indexed authority, bytes2 indexed countryCode, uint64 suspendedAt);
    event AuthorityReinstated(address indexed authority, bytes2 indexed countryCode);

    event InstitutionRegistered(
        uint256 indexed institutionId,
        bytes2 indexed countryCode,
        address indexed activeKey,
        address accreditedBy,
        string name
    );
    event InstitutionKeyRotated(
        uint256 indexed institutionId,
        address indexed oldKey,
        address indexed newKey,
        address authority
    );
    event InstitutionSuspended(
        uint256 indexed institutionId, address indexed authority, uint64 suspendedAt
    );
    event InstitutionReinstated(uint256 indexed institutionId, address indexed authority);

    event BatchAnchored(
        uint256 indexed batchId,
        uint256 indexed institutionId,
        address indexed anchoredByKey,
        bytes32 merkleRoot,
        uint32 credentialCount,
        uint64 anchoredAt,
        string metadataUri
    );
    event BatchInvalidated(
        uint256 indexed batchId,
        uint256 indexed institutionId,
        address indexed invalidatedBy,
        uint64 invalidatedAt,
        string reason
    );
    event CredentialRevoked(
        uint256 indexed batchId,
        uint256 indexed institutionId,
        bytes32 indexed saltedLeafHash,
        address revokedBy,
        uint64 revokedAt
    );

    error OnlyConsortiumAdmin();
    error OnlyActiveAuthority();
    error CountryScopeMismatch(bytes2 authorityCountry, bytes2 institutionCountry);
    error UnauthorizedIssuer();
    error InstitutionSuspendedError();
    error InstitutionStillActive();
    error RegistryIsPaused();
    error InvalidAddress();
    error InvalidCountryCode();
    error EmptyString();
    error AuthorityAlreadyRegistered();
    error AuthorityNotFound();
    error AuthorityAlreadySuspended();
    error AuthorityAlreadyActive();
    error KeyAlreadyAssigned();
    error InstitutionNotFound();
    error InstitutionAlreadySuspended();
    error InstitutionAlreadyActive();
    error InvalidMerkleRoot();
    error InvalidCredentialCount();
    error BatchNotFoundError();
    error BatchAlreadyInvalidated();
    error ForbiddenBatchAccess();
    error InvalidLeafHash();
    error AlreadyRevoked();
    error EmptyRevocationList();

    modifier onlyConsortiumAdmin() {
        if (msg.sender != consortiumAdmin) revert OnlyConsortiumAdmin();
        _;
    }

    modifier whenNotPaused() {
        if (paused) revert RegistryIsPaused();
        _;
    }

    modifier onlyActiveAuthority() {
        if (!_authorities[msg.sender].active) revert OnlyActiveAuthority();
        _;
    }

    constructor(address _consortiumAdmin) {
        if (_consortiumAdmin == address(0)) revert InvalidAddress();
        consortiumAdmin = _consortiumAdmin;
    }

    // -------------------------------------------------------------------------
    // Tier 0: Consortium Admin Governance (Multi-Sig)
    // -------------------------------------------------------------------------

    /// @notice Toggles emergency write pause (Data Act Art. 36). Read verification remains active.
    function setPaused(bool _paused) external onlyConsortiumAdmin {
        paused = _paused;
        emit RegistryPaused(_paused, msg.sender);
    }

    /// @notice Registers a country-scoped national accreditation authority.
    function registerAuthority(address authorityAddr, bytes2 countryCode, string calldata name)
        external
        onlyConsortiumAdmin
    {
        if (authorityAddr == address(0)) revert InvalidAddress();
        if (countryCode == bytes2(0)) revert InvalidCountryCode();
        if (bytes(name).length == 0) revert EmptyString();
        if (_authorities[authorityAddr].registeredAt != 0) revert AuthorityAlreadyRegistered();

        uint64 nowTs = uint64(block.timestamp);
        _authorities[authorityAddr] = AccreditationAuthority({
            countryCode: countryCode,
            name: name,
            active: true,
            registeredAt: nowTs,
            suspendedAt: 0
        });
        _authorityList.push(authorityAddr);

        emit AuthorityRegistered(authorityAddr, countryCode, name, nowTs);
    }

    /// @notice Suspends a national accreditation authority from managing institutions.
    function suspendAuthority(address authorityAddr) external onlyConsortiumAdmin {
        AccreditationAuthority storage auth = _authorities[authorityAddr];
        if (auth.registeredAt == 0) revert AuthorityNotFound();
        if (!auth.active) revert AuthorityAlreadySuspended();

        uint64 nowTs = uint64(block.timestamp);
        auth.active = false;
        auth.suspendedAt = nowTs;

        emit AuthoritySuspended(authorityAddr, auth.countryCode, nowTs);
    }

    /// @notice Reinstates a suspended national accreditation authority.
    function reinstateAuthority(address authorityAddr) external onlyConsortiumAdmin {
        AccreditationAuthority storage auth = _authorities[authorityAddr];
        if (auth.registeredAt == 0) revert AuthorityNotFound();
        if (auth.active) revert AuthorityAlreadyActive();

        auth.active = true;
        auth.suspendedAt = 0;

        emit AuthorityReinstated(authorityAddr, auth.countryCode);
    }

    // -------------------------------------------------------------------------
    // Tier 1: Country-Scoped Accreditation Authority Operations
    // -------------------------------------------------------------------------

    /// @notice Registers a university under the calling authority's country scope.
    function registerInstitution(address institutionKey, string calldata name)
        external
        whenNotPaused
        onlyActiveAuthority
        returns (uint256 institutionId)
    {
        if (institutionKey == address(0)) revert InvalidAddress();
        if (bytes(name).length == 0) revert EmptyString();
        if (keyToInstitutionId[institutionKey] != 0) revert KeyAlreadyAssigned();

        bytes2 country = _authorities[msg.sender].countryCode;
        institutionId = nextInstitutionId++;
        uint64 nowTs = uint64(block.timestamp);

        _institutions[institutionId] = Institution({
            id: institutionId,
            countryCode: country,
            accreditedBy: msg.sender,
            activeKey: institutionKey,
            name: name,
            active: true,
            registeredAt: nowTs,
            suspendedAt: 0
        });
        keyToInstitutionId[institutionKey] = institutionId;

        emit InstitutionRegistered(institutionId, country, institutionKey, msg.sender, name);
    }

    /// @notice Rotates an institution's signing key within the authority's country scope.
    /// @dev Immediately revokes oldKey permissions while preserving the institutionId so
    ///      newKey can still manage revocations on previously anchored batches.
    function rotateInstitutionKey(uint256 institutionId, address newKey)
        external
        whenNotPaused
        onlyActiveAuthority
    {
        if (newKey == address(0)) revert InvalidAddress();
        if (keyToInstitutionId[newKey] != 0) revert KeyAlreadyAssigned();

        Institution storage inst = _requireCountryScopedInstitution(institutionId);
        address oldKey = inst.activeKey;

        delete keyToInstitutionId[oldKey];
        inst.activeKey = newKey;
        keyToInstitutionId[newKey] = institutionId;

        emit InstitutionKeyRotated(institutionId, oldKey, newKey, msg.sender);
    }

    /// @notice Suspends an institution. Blocks new batch anchoring and key-initiated revocations
    ///         while keeping previously anchored batches verifiable.
    function suspendInstitution(uint256 institutionId)
        external
        whenNotPaused
        onlyActiveAuthority
    {
        Institution storage inst = _requireCountryScopedInstitution(institutionId);
        if (!inst.active) revert InstitutionAlreadySuspended();

        uint64 nowTs = uint64(block.timestamp);
        inst.active = false;
        inst.suspendedAt = nowTs;

        emit InstitutionSuspended(institutionId, msg.sender, nowTs);
    }

    /// @notice Reinstates a suspended institution within the authority's country scope.
    function reinstateInstitution(uint256 institutionId)
        external
        whenNotPaused
        onlyActiveAuthority
    {
        Institution storage inst = _requireCountryScopedInstitution(institutionId);
        if (inst.active) revert InstitutionAlreadyActive();

        inst.active = true;
        inst.suspendedAt = 0;

        emit InstitutionReinstated(institutionId, msg.sender);
    }

    /// @notice Allows a country-scoped active authority to revoke an individual credential
    ///         ONLY when the issuing institution is currently suspended (stolen-key fallback).
    function authorityRevokeCredential(uint256 batchId, bytes32 saltedLeafHash)
        external
        whenNotPaused
        onlyActiveAuthority
    {
        if (saltedLeafHash == bytes32(0)) revert InvalidLeafHash();
        BatchRecord storage batch = _batches[batchId];
        if (batch.anchoredAt == 0) revert BatchNotFoundError();

        Institution storage inst = _requireCountryScopedInstitution(batch.institutionId);
        if (inst.active) revert InstitutionStillActive();
        if (revokedAt[batchId][saltedLeafHash] != 0) revert AlreadyRevoked();

        uint64 nowTs = uint64(block.timestamp);
        revokedAt[batchId][saltedLeafHash] = nowTs;

        emit CredentialRevoked(batchId, batch.institutionId, saltedLeafHash, msg.sender, nowTs);
    }

    /// @notice Emergency retroactive invalidation of a compromised batch (allowed even when paused).
    /// @dev Callable by the institution's country-scoped active authority or the consortium admin.
    function invalidateBatch(uint256 batchId, string calldata reason) external {
        if (bytes(reason).length == 0) revert EmptyString();
        BatchRecord storage batch = _batches[batchId];
        if (batch.anchoredAt == 0) revert BatchNotFoundError();
        if (batch.invalidated) revert BatchAlreadyInvalidated();

        if (msg.sender != consortiumAdmin) {
            if (!_authorities[msg.sender].active) revert OnlyActiveAuthority();
            _requireCountryScopedInstitution(batch.institutionId);
        }

        uint64 nowTs = uint64(block.timestamp);
        batch.invalidated = true;
        batch.invalidatedAt = nowTs;
        batch.invalidationReason = reason;

        emit BatchInvalidated(batchId, batch.institutionId, msg.sender, nowTs, reason);
    }

    // -------------------------------------------------------------------------
    // Tier 2: Active Institution Operations (Batch Anchoring & Revocation)
    // -------------------------------------------------------------------------

    /// @notice Anchors a graduating cohort's Merkle root in a single transaction.
    function registerBatch(bytes32 merkleRoot, uint32 credentialCount, string calldata metadataUri)
        external
        whenNotPaused
        returns (uint256 batchId)
    {
        if (merkleRoot == bytes32(0)) revert InvalidMerkleRoot();
        if (credentialCount == 0) revert InvalidCredentialCount();

        uint256 institutionId = _requireActiveInstitution();
        batchId = nextBatchId++;
        uint64 nowTs = uint64(block.timestamp);

        _batches[batchId] = BatchRecord({
            batchId: batchId,
            institutionId: institutionId,
            anchoredByKey: msg.sender,
            merkleRoot: merkleRoot,
            anchoredAt: nowTs,
            credentialCount: credentialCount,
            invalidated: false,
            invalidatedAt: 0,
            invalidationReason: "",
            metadataUri: metadataUri
        });
        _institutionBatchIds[institutionId].push(batchId);

        emit BatchAnchored(
            batchId, institutionId, msg.sender, merkleRoot, credentialCount, nowTs, metadataUri
        );
    }

    /// @notice Revokes a single credential by its salted leaf hash within the caller's own batch.
    function revokeCredential(uint256 batchId, bytes32 saltedLeafHash) external whenNotPaused {
        if (saltedLeafHash == bytes32(0)) revert InvalidLeafHash();
        uint256 institutionId = _requireActiveInstitution();

        BatchRecord storage batch = _batches[batchId];
        if (batch.anchoredAt == 0) revert BatchNotFoundError();
        if (batch.institutionId != institutionId) revert ForbiddenBatchAccess();
        if (revokedAt[batchId][saltedLeafHash] != 0) revert AlreadyRevoked();

        uint64 nowTs = uint64(block.timestamp);
        revokedAt[batchId][saltedLeafHash] = nowTs;

        emit CredentialRevoked(batchId, institutionId, saltedLeafHash, msg.sender, nowTs);
    }

    /// @notice Revokes multiple credentials within a single batch owned by the calling institution.
    function revokeCredentialsBatch(uint256 batchId, bytes32[] calldata saltedLeafHashes)
        external
        whenNotPaused
    {
        uint256 len = saltedLeafHashes.length;
        if (len == 0) revert EmptyRevocationList();

        uint256 institutionId = _requireActiveInstitution();
        BatchRecord storage batch = _batches[batchId];
        if (batch.anchoredAt == 0) revert BatchNotFoundError();
        if (batch.institutionId != institutionId) revert ForbiddenBatchAccess();

        uint64 nowTs = uint64(block.timestamp);
        for (uint256 i = 0; i < len;) {
            bytes32 leafHash = saltedLeafHashes[i];
            if (leafHash == bytes32(0)) revert InvalidLeafHash();
            if (revokedAt[batchId][leafHash] != 0) revert AlreadyRevoked();

            revokedAt[batchId][leafHash] = nowTs;
            emit CredentialRevoked(batchId, institutionId, leafHash, msg.sender, nowTs);
            unchecked {
                ++i;
            }
        }
    }

    // -------------------------------------------------------------------------
    // Tier 3: Public Read-Only Verification (eth_call, zero gas, never paused)
    // -------------------------------------------------------------------------

    /// @notice Verifies a credential's Merkle proof, batch validity, and revocation status.
    function verifyCredential(uint256 batchId, bytes32 saltedLeafHash, bytes32[] calldata proof)
        external
        view
        returns (VerificationResult memory result)
    {
        BatchRecord storage batch = _batches[batchId];
        if (batch.anchoredAt == 0) {
            result.status = VerificationStatus.BatchNotFound;
            return result;
        }

        Institution storage inst = _institutions[batch.institutionId];
        result.institutionId = inst.id;
        result.institutionName = inst.name;
        result.countryCode = inst.countryCode;
        result.institutionCurrentlyActive = inst.active;
        result.anchoredAt = batch.anchoredAt;

        if (batch.invalidated) {
            result.status = VerificationStatus.BatchInvalidated;
            return result;
        }

        // Prevent trivial root-as-leaf bypass on multi-credential batches
        bool validProofShape = (batch.credentialCount == 1 && proof.length == 0)
            || (batch.credentialCount > 1 && proof.length > 0);
        if (!validProofShape || !MerkleProofSHA256.verify(proof, batch.merkleRoot, saltedLeafHash)) {
            result.status = VerificationStatus.InvalidProof;
            return result;
        }

        uint64 revTs = revokedAt[batchId][saltedLeafHash];
        if (revTs != 0) {
            result.status = VerificationStatus.Revoked;
            result.revokedAt = revTs;
            return result;
        }

        result.valid = true;
        result.status = VerificationStatus.Valid;
    }

    // -------------------------------------------------------------------------
    // Read Helpers (for client UI enumeration without a centralized indexer)
    // -------------------------------------------------------------------------

    function getAuthority(address authorityAddr)
        external
        view
        returns (AccreditationAuthority memory)
    {
        return _authorities[authorityAddr];
    }

    function getAuthorities() external view returns (address[] memory) {
        return _authorityList;
    }

    function getInstitution(uint256 institutionId) external view returns (Institution memory) {
        if (_institutions[institutionId].id == 0) revert InstitutionNotFound();
        return _institutions[institutionId];
    }

    function getInstitutionCount() external view returns (uint256) {
        return nextInstitutionId - 1;
    }

    function getBatch(uint256 batchId) external view returns (BatchRecord memory) {
        if (_batches[batchId].anchoredAt == 0) revert BatchNotFoundError();
        return _batches[batchId];
    }

    function getBatchCount() external view returns (uint256) {
        return nextBatchId - 1;
    }

    function getInstitutionBatches(uint256 institutionId)
        external
        view
        returns (uint256[] memory)
    {
        return _institutionBatchIds[institutionId];
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    function _requireActiveInstitution() internal view returns (uint256 institutionId) {
        institutionId = keyToInstitutionId[msg.sender];
        if (institutionId == 0) revert UnauthorizedIssuer();
        if (!_institutions[institutionId].active) revert InstitutionSuspendedError();
    }

    function _requireCountryScopedInstitution(uint256 institutionId)
        internal
        view
        returns (Institution storage inst)
    {
        inst = _institutions[institutionId];
        if (inst.id == 0) revert InstitutionNotFound();
        bytes2 authCountry = _authorities[msg.sender].countryCode;
        if (authCountry != inst.countryCode) {
            revert CountryScopeMismatch(authCountry, inst.countryCode);
        }
    }
}
