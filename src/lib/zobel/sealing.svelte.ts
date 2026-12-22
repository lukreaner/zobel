/**
 * Whether the account has the key that seals its account data. Without it Sable's core writes a
 * sealed document readable to the server, which is fine for a list of chats but not for what
 * quotes messages: such documents only sync with it (`enabled`), and the core refuses them too
 * (`sealed_account_data.rs`).
 */
export const sealing = $state({ possible: false });
