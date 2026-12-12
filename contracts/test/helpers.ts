import { fhevm } from 'hardhat';
export async function paidSummon(arena: any, player: any) {
  await (await arena.connect(player).startSummon()).wait();
  const pending = await arena.getPendingSummon(player.address);
  const result = await fhevm.publicDecrypt([pending.paymentHandle]);
  const paid = Boolean(result.clearValues[pending.paymentHandle as `0x${string}`]);
  if (!paid) throw Error('Test helper summon was not funded');
  await (await arena.connect(player).settleSummon(true, result.decryptionProof)).wait();
}
