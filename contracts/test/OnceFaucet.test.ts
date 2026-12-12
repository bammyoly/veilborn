import {expect} from 'chai';
import {ethers,fhevm} from 'hardhat';
import {FhevmType} from '@fhevm/hardhat-plugin';
import {time} from '@nomicfoundation/hardhat-network-helpers';

describe('One-time starter faucet', function () {
 it('grants exactly once per wallet even after time passes, while allowing other wallets', async function () {
  if(!fhevm.isMock)this.skip();
  const [owner,alice,bob]=await ethers.getSigners();
  const shard=await (await ethers.getContractFactory('VeilShardOnce')).deploy(owner.address);
  const address=await shard.getAddress();
  expect(await shard.starterClaimed(alice.address)).eq(false);
  await shard.connect(alice).claimFaucet(false);
  expect(await shard.starterClaimed(alice.address)).eq(true);
  const balance=await fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(alice.address),address,alice);
  expect(balance).eq(500_000_000n);
  await expect(shard.connect(alice).claimFaucet(false)).to.be.revertedWithCustomError(shard,'StarterAlreadyClaimed');
  await time.increase(365*24*60*60);
  await expect(shard.connect(alice).claimFaucet(false)).to.be.revertedWithCustomError(shard,'StarterAlreadyClaimed');
  await shard.connect(bob).claimFaucet(false);
  expect(await shard.starterClaimed(bob.address)).eq(true);
  expect(await fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(bob.address),address,bob)).eq(500_000_000n);
 });
 it('preserves optional arena operator approval on first claim', async function () {
  if(!fhevm.isMock)this.skip();const [owner,alice]=await ethers.getSigners();
  const shard=await(await ethers.getContractFactory('VeilShardOnce')).deploy(owner.address);
  await shard.setArenaContract(owner.address);await shard.connect(alice).claimFaucet(true);
  expect(await shard.isOperator(alice.address,owner.address)).eq(true);
 });
});
