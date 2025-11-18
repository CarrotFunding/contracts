import { expect } from "chai";
import { ethers, upgrades } from "hardhat";
import { CarrotFBI } from "../typechain-types";
import { MockERC20 } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("CarrotFBI NFT Contract", function () {
  let nftContract: CarrotFBI;
  let mockUSDC: MockERC20;
  let owner: HardhatEthersSigner;
  let minter: HardhatEthersSigner;
  let pauser: HardhatEthersSigner;
  let recipient1: HardhatEthersSigner;
  let recipient2: HardhatEthersSigner;
  let oivAddress: HardhatEthersSigner;
  let opsAddress: HardhatEthersSigner;
  let other: HardhatEthersSigner;

  const MAX_MINT_LIMIT = 10000;
  const BASE_URI = "https://api.example.com/metadata/";

  beforeEach(async function () {
    [
      owner,
      minter,
      pauser,
      recipient1,
      recipient2,
      oivAddress,
      opsAddress,
      other,
    ] = await ethers.getSigners();

    // Deploy MockERC20 for USDC
    const mockERC20Factory = await ethers.getContractFactory("ERC20Mock");
    mockUSDC = await mockERC20Factory.deploy();
    await mockUSDC.waitForDeployment();
    await mockUSDC.mint(await owner.getAddress(), ethers.parseUnits("1000000", 18));

    // Deploy NFT contract as upgradeable proxy
    const nftFactory = await ethers.getContractFactory("CarrotFBI");
    nftContract = (await upgrades.deployProxy(
      nftFactory,
      [
        MAX_MINT_LIMIT,
        await oivAddress.getAddress(),
        await opsAddress.getAddress(),
        await mockUSDC.getAddress(),
      ],
      {
        initializer: "initialize",
      }
    )) as CarrotFBI;

    await nftContract.waitForDeployment();

    // Grant roles
    const MINTER_ROLE = await nftContract.MINTER_ROLE();
    const PAUSER_ROLE = await nftContract.PAUSER_ROLE();

    await nftContract.grantRole(MINTER_ROLE, await minter.getAddress());
    await nftContract.grantRole(PAUSER_ROLE, await pauser.getAddress());
  });

  describe("Initialization", function () {
    it("Should initialize with correct parameters", async function () {
      expect(await nftContract.maxMintLimit()).to.equal(MAX_MINT_LIMIT);
      expect(await nftContract.OIV_ADDRESS()).to.equal(
        await oivAddress.getAddress()
      );
      expect(await nftContract.OPS_ADDRESS()).to.equal(
        await opsAddress.getAddress()
      );
      expect(await nftContract.USDC_ADDRESS()).to.equal(
        await mockUSDC.getAddress()
      );
    });

    it("Should set correct name and symbol", async function () {
      expect(await nftContract.name()).to.equal("Funded Bunny Initiative");
      expect(await nftContract.symbol()).to.equal("FBI");
    });

    it("Should grant DEFAULT_ADMIN_ROLE to deployer", async function () {
      const DEFAULT_ADMIN_ROLE = await nftContract.DEFAULT_ADMIN_ROLE();
      expect(
        await nftContract.hasRole(DEFAULT_ADMIN_ROLE, await owner.getAddress())
      ).to.be.true;
    });

    it("Should start with tokenId 0", async function () {
      // First mint should have tokenId 0
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 1);
      expect(await nftContract.ownerOf(0)).to.equal(
        await recipient1.getAddress()
      );
    });
  });

  describe("Minting", function () {
    it("Should mint NFT to recipient", async function () {
      await expect(
        nftContract.connect(minter).mintNFT(await recipient1.getAddress(), 1)
      )
        .to.emit(nftContract, "Mint")
        .withArgs(await recipient1.getAddress(), 1);

      expect(await nftContract.ownerOf(0)).to.equal(
        await recipient1.getAddress()
      );
      expect(
        await nftContract.balanceOf(await recipient1.getAddress())
      ).to.equal(1);
    });

    it("Should mint multiple NFTs in one transaction", async function () {
      const mintAmount = 5;
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), mintAmount);

      for (let i = 0; i < mintAmount; i++) {
        expect(await nftContract.ownerOf(i)).to.equal(
          await recipient1.getAddress()
        );
      }
      expect(
        await nftContract.balanceOf(await recipient1.getAddress())
      ).to.equal(mintAmount);
    });

    it("Should increment tokenId sequentially", async function () {
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 2);
      await nftContract
        .connect(minter)
        .mintNFT(await recipient2.getAddress(), 3);

      expect(await nftContract.ownerOf(0)).to.equal(
        await recipient1.getAddress()
      );
      expect(await nftContract.ownerOf(1)).to.equal(
        await recipient1.getAddress()
      );
      expect(await nftContract.ownerOf(2)).to.equal(
        await recipient2.getAddress()
      );
      expect(await nftContract.ownerOf(3)).to.equal(
        await recipient2.getAddress()
      );
      expect(await nftContract.ownerOf(4)).to.equal(
        await recipient2.getAddress()
      );
    });

    it("Should revert if minting exceeds max limit", async function () {
      // Mint up to the limit
      for(let i = 0; i < MAX_MINT_LIMIT/100; i++) {
        await nftContract
            .connect(minter)
            .mintNFT(await recipient1.getAddress(), 100);
      }

      // Try to mint one more
      await expect(
        nftContract.connect(minter).mintNFT(await recipient1.getAddress(), 1)
      ).to.be.revertedWith("Mint limit reached");
    });

    it("Should revert if non-minter tries to mint", async function () {
      await expect(
        nftContract.connect(other).mintNFT(await recipient1.getAddress(), 1)
      ).to.be.revertedWithCustomError(
        nftContract,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("Should call splitFunds after minting", async function () {
      // Transfer some USDC to the contract
      const usdcAmount = ethers.parseUnits("1000", 18);
      await mockUSDC.transfer(await nftContract.getAddress(), usdcAmount);

      // Mint should trigger splitFunds
      await expect(
        nftContract.connect(minter).mintNFT(await recipient1.getAddress(), 1)
      ).to.emit(nftContract, "SplitExecuted");
    });
  });

  describe("Pausing", function () {
    it("Should pause contract", async function () {
      await nftContract.connect(pauser).pause();
      expect(await nftContract.paused()).to.be.true;
    });

    it("Should unpause contract", async function () {
      await nftContract.connect(pauser).pause();
      await nftContract.connect(pauser).unpause();
      expect(await nftContract.paused()).to.be.false;
    });

    it("Should prevent minting when paused", async function () {
      await nftContract.connect(pauser).pause();
      await expect(
        nftContract.connect(minter).mintNFT(await recipient1.getAddress(), 1)
      ).to.be.revertedWithCustomError(nftContract, "EnforcedPause");
    });

    it("Should prevent transfers when paused", async function () {
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 1);
      await nftContract.connect(pauser).pause();

      await expect(
        nftContract
          .connect(recipient1)
          .transferFrom(
            await recipient1.getAddress(),
            await recipient2.getAddress(),
            0
          )
      ).to.be.revertedWithCustomError(nftContract, "EnforcedPause");
    });

    it("Should revert if non-pauser tries to pause", async function () {
      await expect(
        nftContract.connect(other).pause()
      ).to.be.revertedWithCustomError(
        nftContract,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("URI Management", function () {
    it("Should change base URI and reflect in token URI", async function () {
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 1);
      await nftContract.connect(owner).changeUri(BASE_URI);

      const tokenURI = await nftContract.tokenURI(0);
      expect(tokenURI).to.equal(`${BASE_URI}0`);
    });

    it("Should revert if non-admin tries to change URI", async function () {
      await expect(
        nftContract.connect(other).changeUri(BASE_URI)
      ).to.be.revertedWithCustomError(
        nftContract,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("Fund Splitting", function () {
    it("Should split funds 50/50 between OPS and OIV", async function () {
      const totalAmount = ethers.parseUnits("1000", 18);
      await mockUSDC.transfer(await nftContract.getAddress(), totalAmount);

      const opsBalanceBefore = await mockUSDC.balanceOf(
        await opsAddress.getAddress()
      );
      const oivBalanceBefore = await mockUSDC.balanceOf(
        await oivAddress.getAddress()
      );

      await expect(nftContract.splitFunds()).to.emit(
        nftContract,
        "SplitExecuted"
      );

      const opsBalanceAfter = await mockUSDC.balanceOf(
        await opsAddress.getAddress()
      );
      const oivBalanceAfter = await mockUSDC.balanceOf(
        await oivAddress.getAddress()
      );

      const opsReceived = opsBalanceAfter - opsBalanceBefore;
      const oivReceived = oivBalanceAfter - oivBalanceBefore;

      expect(opsReceived).to.equal(totalAmount / 2n);
      expect(oivReceived).to.equal(totalAmount / 2n);
      expect(await mockUSDC.balanceOf(await nftContract.getAddress())).to.equal(
        0
      );
    });

    it("Should handle odd amounts correctly", async function () {
      const totalAmount = ethers.parseUnits("1001", 18);
      await mockUSDC.transfer(await nftContract.getAddress(), totalAmount);

      await nftContract.splitFunds();

      const opsBalance = await mockUSDC.balanceOf(
        await opsAddress.getAddress()
      );
      const oivBalance = await mockUSDC.balanceOf(
        await oivAddress.getAddress()
      );
      const contractBalance = await mockUSDC.balanceOf(
        await nftContract.getAddress()
      );

      // OPS gets half, OIV gets the remainder
      expect(opsBalance).to.equal(totalAmount / 2n);
      expect(oivBalance + contractBalance).to.equal(
        totalAmount - totalAmount / 2n
      );
    });

    it("Should be callable by anyone", async function () {
      const totalAmount = ethers.parseUnits("100", 18);
      await mockUSDC.transfer(await nftContract.getAddress(), totalAmount);

      await expect(nftContract.connect(other).splitFunds()).to.emit(
        nftContract,
        "SplitExecuted"
      );
    });
  });

  describe("Split Recipients Management", function () {
    it("Should update split recipients", async function () {
      const newOiv = await recipient1.getAddress();
      const newOps = await recipient2.getAddress();

      await expect(
        nftContract.connect(owner).setSplitReceipients(newOiv, newOps)
      )
        .to.emit(nftContract, "SplitAddressesChanged")
        .withArgs(newOiv, newOps);

      expect(await nftContract.OIV_ADDRESS()).to.equal(newOiv);
      expect(await nftContract.OPS_ADDRESS()).to.equal(newOps);
    });

    it("Should revert if zero address is provided", async function () {
      await expect(
        nftContract
          .connect(owner)
          .setSplitReceipients(
            ethers.ZeroAddress,
            await recipient1.getAddress()
          )
      ).to.be.revertedWith("Zero address");

      await expect(
        nftContract
          .connect(owner)
          .setSplitReceipients(
            await recipient1.getAddress(),
            ethers.ZeroAddress
          )
      ).to.be.revertedWith("Zero address");
    });

    it("Should revert if non-admin tries to set recipients", async function () {
      await expect(
        nftContract
          .connect(other)
          .setSplitReceipients(
            await recipient1.getAddress(),
            await recipient2.getAddress()
          )
      ).to.be.revertedWithCustomError(
        nftContract,
        "AccessControlUnauthorizedAccount"
      );
    });

    it("Should use new addresses for fund splitting", async function () {
      const newOiv = await recipient1.getAddress();
      const newOps = await recipient2.getAddress();
      await nftContract.connect(owner).setSplitReceipients(newOiv, newOps);

      const totalAmount = ethers.parseUnits("1000", 18);
      await mockUSDC.transfer(await nftContract.getAddress(), totalAmount);

      const newOivBalanceBefore = await mockUSDC.balanceOf(newOiv);
      const newOpsBalanceBefore = await mockUSDC.balanceOf(newOps);

      await nftContract.splitFunds();

      const newOivBalanceAfter = await mockUSDC.balanceOf(newOiv);
      const newOpsBalanceAfter = await mockUSDC.balanceOf(newOps);

      expect(newOivBalanceAfter - newOivBalanceBefore).to.be.gt(0);
      expect(newOpsBalanceAfter - newOpsBalanceBefore).to.be.gt(0);
    });
  });

  describe("ERC721 Standard Functions", function () {
    beforeEach(async function () {
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 3);
    });

    it("Should return correct balance", async function () {
      expect(
        await nftContract.balanceOf(await recipient1.getAddress())
      ).to.equal(3);
    });

    it("Should return correct owner of token", async function () {
      expect(await nftContract.ownerOf(0)).to.equal(
        await recipient1.getAddress()
      );
      expect(await nftContract.ownerOf(1)).to.equal(
        await recipient1.getAddress()
      );
      expect(await nftContract.ownerOf(2)).to.equal(
        await recipient1.getAddress()
      );
    });

    it("Should transfer token", async function () {
      await nftContract
        .connect(recipient1)
        .transferFrom(
          await recipient1.getAddress(),
          await recipient2.getAddress(),
          0
        );

      expect(await nftContract.ownerOf(0)).to.equal(
        await recipient2.getAddress()
      );
      expect(
        await nftContract.balanceOf(await recipient1.getAddress())
      ).to.equal(2);
      expect(
        await nftContract.balanceOf(await recipient2.getAddress())
      ).to.equal(1);
    });

    it("Should approve token transfer", async function () {
      await nftContract
        .connect(recipient1)
        .approve(await recipient2.getAddress(), 0);
      expect(await nftContract.getApproved(0)).to.equal(
        await recipient2.getAddress()
      );
    });

    it("Should set approval for all", async function () {
      await nftContract
        .connect(recipient1)
        .setApprovalForAll(await recipient2.getAddress(), true);
      expect(
        await nftContract.isApprovedForAll(
          await recipient1.getAddress(),
          await recipient2.getAddress()
        )
      ).to.be.true;
    });
  });

  describe("Access Control", function () {
    it("Should grant MINTER_ROLE", async function () {
      const MINTER_ROLE = await nftContract.MINTER_ROLE();
      expect(await nftContract.hasRole(MINTER_ROLE, await minter.getAddress()))
        .to.be.true;
    });

    it("Should grant PAUSER_ROLE", async function () {
      const PAUSER_ROLE = await nftContract.PAUSER_ROLE();
      expect(await nftContract.hasRole(PAUSER_ROLE, await pauser.getAddress()))
        .to.be.true;
    });

    it("Should allow admin to revoke roles", async function () {
      const MINTER_ROLE = await nftContract.MINTER_ROLE();
      await nftContract
        .connect(owner)
        .revokeRole(MINTER_ROLE, await minter.getAddress());

      expect(await nftContract.hasRole(MINTER_ROLE, await minter.getAddress()))
        .to.be.false;

      await expect(
        nftContract.connect(minter).mintNFT(await recipient1.getAddress(), 1)
      ).to.be.revertedWithCustomError(
        nftContract,
        "AccessControlUnauthorizedAccount"
      );
    });
  });

  describe("Edge Cases", function () {
    it("Should handle minting zero NFTs", async function () {
      // This should not revert but also not mint anything
      await nftContract
        .connect(minter)
        .mintNFT(await recipient1.getAddress(), 0);
      expect(
        await nftContract.balanceOf(await recipient1.getAddress())
      ).to.equal(0);
    });

    it("Should handle splitting when contract has no funds", async function () {
      // Should not revert, just emit event with 0 values
      await expect(nftContract.splitFunds())
        .to.emit(nftContract, "SplitExecuted")
        .withArgs(0, 0);
    });

    it("Should handle multiple consecutive splits", async function () {
      await mockUSDC.transfer(
        await nftContract.getAddress(),
        ethers.parseUnits("100", 18)
      );
      await nftContract.splitFunds();

      await mockUSDC.transfer(
        await nftContract.getAddress(),
        ethers.parseUnits("200", 18)
      );
      await nftContract.splitFunds();

      expect(await mockUSDC.balanceOf(await nftContract.getAddress())).to.equal(
        0
      );
    });
  });
});
