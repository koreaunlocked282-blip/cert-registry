// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ICertificateRegistry} from "./ICertificateRegistry.sol";

/// @title CertificateRegistry
/// @notice Admin-governed registry of certificate SHA-256 fingerprints.
/// @dev Design decisions (see docs/SPEC.md section 4):
///      D1 A removed issuer can still revoke certificates it originally issued.
///      D2 verify() never reverts for an unknown hash; it returns Status.NotFound.
///      D3 Only the original issuer can revoke.
///      D4 Revocation is one-way.
///      D5 The admin is fixed at deployment; there is no admin transfer in v1.
///      The contract makes no external calls, so no reentrancy guard is needed.
contract CertificateRegistry is ICertificateRegistry {
    /// @inheritdoc ICertificateRegistry
    address public immutable admin;

    mapping(address => bool) private _issuers;
    mapping(bytes32 => Certificate) private _certificates;

    modifier onlyAdmin() {
        if (msg.sender != admin) revert NotAdmin();
        _;
    }

    modifier onlyIssuer() {
        if (!_issuers[msg.sender]) revert NotIssuer();
        _;
    }

    constructor() {
        admin = msg.sender;
    }

    // ---------------------------------------------------------------------
    // Admin functions
    // ---------------------------------------------------------------------

    /// @notice Approve an address to issue certificates.
    /// @dev The admin may also be approved as an issuer. Admin and issuer
    ///      roles are independent: removing the admin from the issuer list
    ///      does NOT remove admin rights, and admin rights do NOT imply issuer rights.
    function addIssuer(address issuer) external onlyAdmin {
        if (issuer == address(0)) revert InvalidAddress();
        if (_issuers[issuer]) revert IssuerAlreadyApproved(issuer);

        _issuers[issuer] = true;
        emit IssuerAdded(issuer, msg.sender);
    }

    /// @notice Remove an issuer's approval.
    /// @dev Only blocks future issue() calls. Certificates already issued are
    ///      not changed (D1), and the issuer can still revoke them.
    function removeIssuer(address issuer) external onlyAdmin {
        if (!_issuers[issuer]) revert IssuerNotApproved(issuer);

        _issuers[issuer] = false;
        emit IssuerRemoved(issuer, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Issuer functions
    // ---------------------------------------------------------------------

    /// @notice Register the SHA-256 fingerprint of a certificate.
    /// @param certificateHash bytes32 SHA-256 of the exact certificate file bytes.
    function issue(bytes32 certificateHash) external onlyIssuer {
        if (certificateHash == bytes32(0)) revert InvalidHash();
        if (_certificates[certificateHash].issuer != address(0)) {
            revert AlreadyIssued(certificateHash);
        }

        uint64 issuedAt = uint64(block.timestamp);
        _certificates[certificateHash] = Certificate({
            issuer: msg.sender,
            issuedAt: issuedAt,
            revokedAt: 0,
            revoked: false
        });

        emit CertificateIssued(certificateHash, msg.sender, issuedAt);
    }

    /// @notice Revoke a certificate. Only its original issuer may call this, even if
    ///         that issuer has since been removed from the approved list (D1, D3).
    function revoke(bytes32 certificateHash) external {
        Certificate storage cert = _certificates[certificateHash];
        if (cert.issuer == address(0)) revert NotFound(certificateHash);
        if (cert.issuer != msg.sender) revert NotOriginalIssuer();
        if (cert.revoked) revert AlreadyRevoked(certificateHash);

        uint64 revokedAt = uint64(block.timestamp);
        cert.revoked = true;
        cert.revokedAt = revokedAt;

        emit CertificateRevoked(certificateHash, msg.sender, revokedAt);
    }

    // ---------------------------------------------------------------------
    // Public read functions
    // ---------------------------------------------------------------------

    /// @inheritdoc ICertificateRegistry
    function verify(bytes32 certificateHash)
        external
        view
        returns (Status status, address issuer, uint64 issuedAt, uint64 revokedAt)
    {
        Certificate storage cert = _certificates[certificateHash];
        if (cert.issuer == address(0)) {
            return (Status.NotFound, address(0), 0, 0);
        }
        status = cert.revoked ? Status.Revoked : Status.Valid;
        return (status, cert.issuer, cert.issuedAt, cert.revokedAt);
    }

    /// @inheritdoc ICertificateRegistry
    function isIssuer(address account) external view returns (bool) {
        return _issuers[account];
    }
}
