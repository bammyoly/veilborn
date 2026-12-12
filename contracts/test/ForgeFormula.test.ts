import {expect} from 'chai';
import {ethers,fhevm} from 'hardhat';
import {FhevmType} from '@fhevm/hardhat-plugin';

describe('Encrypted fusion formula and contributor count', function () {
  it('keeps rarity, rounds donor down, tracks combined originals and rejects over-cap ancestry', async function () {
    if (!fhevm.isMock) this.skip();
    const [owner]=await ethers.getSigners();
    const library=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const harness=await (await ethers.getContractFactory('ForgeCircuitHarness',{libraries:{VeilFHECircuit:await library.getAddress()}})).deploy();
    const address=await harness.getAddress();
    const pack=(arch:number,rarity:number,atk:number,def:number,spd:number,count=0)=>BigInt(arch)|(BigInt(rarity)<<3n)|(BigInt(atk)<<8n)|(BigInt(def)<<24n)|(BigInt(spd)<<40n)|(BigInt(count)<<56n);
    async function calculate(a:bigint,b:bigint){await harness.calculate(a,b);const [valid,word]=await harness.handles();return {ok:await fhevm.userDecryptEbool(valid,address,owner),word:await fhevm.userDecryptEuint(FhevmType.euint64,word,address,owner)};}
    const a=pack(2,1,100,203,307),b=pack(2,1,31,42,53);
    const first=await calculate(a,b);expect(first.ok).to.equal(true);expect(first.word).to.equal(pack(2,1,107,213,320,2));
    const third=await calculate(first.word,b);expect(third.ok).to.equal(true);expect(third.word).to.equal(pack(2,1,114,223,333,3));
    const merged=await calculate(first.word,first.word);expect(merged.word).to.equal(pack(2,1,133,266,400,4));
    expect((await calculate(a,pack(3,1,1,1,1))).ok).to.equal(false);
    expect((await calculate(a,pack(2,2,1,1,1))).ok).to.equal(false);
    expect((await calculate(pack(2,1,4090,4095,4094,254),b)).word).to.equal(pack(2,1,4095,4095,4095,255));
    expect((await calculate(pack(2,1,100,100,100,255),b)).ok).to.equal(false);
  });
});
