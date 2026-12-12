/** Progress labels for chat tools. */
export const TOOL_LABELS = {
  searchCatalog: 'Searching the catalogue',
  getRewardDetails: 'Checking the reward',
  getWallet: 'Reading your wallet',
  proposeRedemption: 'Drafting a proposal',
  presentRewards: 'Laying out the picks',
  presentComparison: 'Building the comparison',
  searchTerms: 'Reading the terms',
  rememberPreference: 'Noting that for this chat',
  findExpiryRescue: 'Fitting rewards to your expiring points',
} as const;

export type ToolName = keyof typeof TOOL_LABELS;
