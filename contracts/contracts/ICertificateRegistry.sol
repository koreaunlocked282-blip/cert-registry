// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title ICertificateRegistry
/// @notice Stores SHA-256 fingerprints of certificates issued by approved institutions.
/// @dev Only hashes and minimal metadata are stored on-chain. Certificate files and
///      personal data never touch the chain.
interface ICertificateRegistry {
    /// @dev NotFound is the zero value, so an unset mapping entry is NotFound by default.
    enum Status {
        NotFound,
        Valid,
        Revoked
    }

    struct Certificate {
        address issuer;   // original issuer; never changes, even if the issuer is removed
        uint64 issuedAt;  // block timestamp of issue()
        uint64 revokedAt; // block timestamp of revoke(), 0 while not revoked
        bool revoked;
    }

    event IssuerAdded(address indexed issuer, address indexed by);
    event IssuerRemoved(address indexed issuer, address indexed by);
    event CertificateIssued(bytes32 indexed certificateHash, address indexed issuer, uint64 issuedAt);
    event CertificateRevoked(bytes32 indexed certificateHash, address indexed issuer, uint64 revokedAt);

    // Required errors (from the master prompt)
    error NotAdmin();
    error NotIssuer();
    error AlreadyIssued(bytes32 certificateHash);
    error NotFound(bytes32 certificateHash);
    error NotOriginalIssuer();
    error AlreadyRevoked(bytes32 certificateHash);

    // Additional errors (added in Phase 2 for input validation)
    error InvalidAddress();
    error InvalidHash();
    error IssuerAlreadyApproved(address issuer);
    error IssuerNotApproved(address issuer);

    /// @notice The single administrator, set at deployment.
    function admin() external view returns (address);

    function addIssuer(address issuer) external;
    function removeIssuer(address issuer) external;
    function issue(bytes32 certificateHash) external;
    function revoke(bytes32 certificateHash) external;

    /// @notice Public, read-only. Never reverts for an unknown hash; returns Status.NotFound instead.
    function verify(bytes32 certificateHash)
        external
        view
        returns (Status status, address issuer, uint64 issuedAt, uint64 revokedAt);

    function isIssuer(address account) external view returns (bool);
}
