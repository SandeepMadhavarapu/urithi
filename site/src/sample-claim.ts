export const sampleClaim = {
  reference: "UR-02481",
  deceased: "Josephat Kamau Mwangi",
  claimant: "Grace Wanjiku Kamau",
};

const protectedShare = {
  name: "Peter",
  role: "Son · Protected share",
  amount: 4500,
  protected: true,
};
export const shares: ReadonlyArray<{
  name: string;
  role: string;
  amount: number;
  protected?: boolean;
}> = [
  { name: "Grace", role: "Daughter · Claimant", amount: 4500 },
  { name: "Wanjiru", role: "Spouse", amount: 6000 },
  { name: "Daniel", role: "Son", amount: 3450 },
  protectedShare,
];

export const estateTotal = shares.reduce((total, share) => total + share.amount, 0);
export const protectedAmount = protectedShare.amount;
export const payoutToGrace = estateTotal - protectedAmount;
