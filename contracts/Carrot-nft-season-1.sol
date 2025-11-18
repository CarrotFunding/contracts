// SPDX-License-Identifier: MIT
// Compatible with OpenZeppelin Contracts ^5.4.0
pragma solidity ^0.8.27;

import {AccessControlUpgradeable} from "@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol";
import {ERC721Upgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/ERC721Upgradeable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ERC721PausableUpgradeable} from "@openzeppelin/contracts-upgradeable/token/ERC721/extensions/ERC721PausableUpgradeable.sol";
import {Initializable} from "@openzeppelin/contracts-upgradeable/proxy/utils/Initializable.sol";

contract CarrotFBI is Initializable, ERC721Upgradeable, ERC721PausableUpgradeable, AccessControlUpgradeable {

    bytes32 public constant PAUSER_ROLE = keccak256("PAUSER_ROLE");
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");

    uint256 private _nextTokenId;

    uint256 public maxMintLimit;

    string baseUri;

    address public OIV_ADDRESS;
    address public OPS_ADDRESS;
    address public USDC_ADDRESS;

    event SplitExecuted(uint256 opsReceived, uint256 oivReceived);
    event Mint(address receiver, uint256 nftAmount);
    event SplitAddressesChanged(address newOiv, address newOps);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        uint256 limit,
        address oivAddress,
        address opsAddress,
        address usdcAddress)
    public initializer
    {
        __ERC721_init("Funded Bunny Initiative", "FBI");
        __ERC721Pausable_init();
        __AccessControl_init();

        _grantRole(DEFAULT_ADMIN_ROLE, msg.sender);

        maxMintLimit = limit;

        OIV_ADDRESS = oivAddress;
        OPS_ADDRESS = opsAddress;
        USDC_ADDRESS = usdcAddress;
    }

    function _baseURI() internal view override returns (string memory) {
        return baseUri;
    }

    function changeUri(string calldata newUri) external onlyRole(DEFAULT_ADMIN_ROLE) {
        baseUri = newUri;
    }

    function pause() public onlyRole(PAUSER_ROLE) {
        _pause();
    }

    function unpause() public onlyRole(PAUSER_ROLE) {
        _unpause();
    }

    function mintNFT(address receiver, uint256 nb_nft) public onlyRole(MINTER_ROLE) payable {

        for (uint i; i < nb_nft; ++i) {
            require(_nextTokenId < maxMintLimit, "Mint limit reached");
            uint256 tokenId = _nextTokenId++;
            _safeMint(receiver, tokenId);
        }
        splitFunds();

        emit Mint(receiver, nb_nft);
    }

    function splitFunds() public {
        uint startingBalance = IERC20(USDC_ADDRESS).balanceOf(address(this));
        IERC20(USDC_ADDRESS).transfer(OPS_ADDRESS, startingBalance / 2);

        uint remainingBalance = IERC20(USDC_ADDRESS).balanceOf(address(this));
        IERC20(USDC_ADDRESS).transfer(OIV_ADDRESS, remainingBalance);

        emit SplitExecuted(startingBalance / 2, remainingBalance);
    }

    function setSplitReceipients(address newOiv, address newOps) public onlyRole(DEFAULT_ADMIN_ROLE) {
        require(newOiv != address(0) && newOps != address(0), "Zero address");

        OIV_ADDRESS = newOiv;
        OPS_ADDRESS = newOps;

        emit SplitAddressesChanged(newOiv, newOps);
    }

    function _update(address to, uint256 tokenId, address auth)
    internal
    override(ERC721Upgradeable, ERC721PausableUpgradeable)
    returns (address)
    {
        return super._update(to, tokenId, auth);
    }

    function supportsInterface(bytes4 interfaceId)
    public
    view
    override(ERC721Upgradeable, AccessControlUpgradeable)
    returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
