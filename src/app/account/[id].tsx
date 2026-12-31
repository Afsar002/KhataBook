/** Single account: balance, rename/delete, and its full history. */
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pencil, ReceiptText, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Card } from '@/components/card';
import { feedback } from '@/components/feedback';
import { EmptyState } from '@/components/empty-state';
import { FitText } from '@/components/fit-text';
import { LargeButton } from '@/components/large-button';
import { Screen } from '@/components/screen';
import { ScreenHeader } from '@/components/screen-header';
import { TextField } from '@/components/text-field';
import { ThemedText } from '@/components/themed-text';
import { TransactionItem } from '@/components/transaction-item';
import { InterFonts, Spacing } from '@/constants/theme';
import { useAccount } from '@/hooks/use-account';
import { useAccounts } from '@/hooks/use-accounts';
import { useTheme } from '@/hooks/use-theme';
import type { LedgerRow } from '@/types';
import { confirmDelete } from '@/utils/confirm';
import { formatINR } from '@/utils/format';

const TYPE_LABELS = { cash: 'Cash', bank: 'Bank', wallet: 'Wallet' } as const;

export default function AccountDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const accountId = Number(id);

  const { account, ledger, hasMore, loadMore, loadingMore, refresh, removeEntry } = useAccount(
    accountId
  );
  const { rename, remove } = useAccounts();

  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const handleRemoveEntry = useCallback(
    (rowId: number) => {
      const row = ledger.find((r) => r.id === rowId);
      if (!row) {
        return;
      }
      // Opening Balance entries are immutable — never deletable from the ledger.
      if (row.entryKind === 'opening') {
        feedback.alert({
          title: 'Opening Balance',
          message: 'The opening balance entry cannot be deleted.',
          tone: 'info',
        });
        return;
      }
      confirmDelete('Delete entry?', 'This cannot be undone.', () => void removeEntry(row));
    },
    [ledger, removeEntry]
  );

  /** Stable row handler so memoized list rows skip re-renders. */
  const handleRemoveRow = useCallback(
    (row: LedgerRow) => handleRemoveEntry(row.id),
    [handleRemoveEntry]
  );

  if (!account) {
    return (
      <Screen>
        <ScreenHeader title="Account" />
        <Card>
          <EmptyState type="account" title="Account not found" message="It may have been deleted." />
        </Card>
      </Screen>
    );
  }

  const handleRename = async () => {
    const name = editName.trim();
    if (!name) {
      return;
    }
    await rename(accountId, name);
    setEditing(false);
  };

  const handleDelete = () => {
    confirmDelete('Delete account?', 'This cannot be undone.', async () => {
      const ok = await remove(accountId);
      if (!ok) {
        feedback.alert({
          title: "Can't delete",
          message: 'This account has entries (income, expense or transfers). Delete those first.',
          tone: 'danger',
        });
        return;
      }
      router.back();
    });
  };

  return (
    <Screen>
      <ScreenHeader title={account.name} />

      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          {TYPE_LABELS[account.type]}
        </ThemedText>
        <FitText fontSize={34} style={[styles.balance, { color: account.balance < 0 ? theme.expense : theme.primary }]}>
          {formatINR(account.balance)}
        </FitText>
        <View style={styles.actions}>
          <LargeButton
            title="Rename"
            variant="outline"
            icon={Pencil}
            onPress={() => {
              setEditName(account.name);
              setEditing(true);
            }}
            style={styles.actionButton}
          />
          <LargeButton
            title="Delete"
            variant="expense"
            icon={Trash2}
            onPress={handleDelete}
            style={styles.actionButton}
          />
        </View>
      </Card>

      {editing && (
        <Card style={styles.editCard}>
          <TextField
            label="Account name"
            value={editName}
            onChangeText={setEditName}
            accessibilityLabel="Account name"
            autoFocus
          />
          <LargeButton title="Save name" onPress={handleRename} />
          <LargeButton title="Cancel" variant="outline" onPress={() => setEditing(false)} />
        </Card>
      )}

      <ThemedText type="smallBold" themeColor="textSecondary">
        History
      </ThemedText>

      {ledger.length === 0 ? (
        <Card>
          <EmptyState
            type="entries"
            title="No entries yet"
            message="Income, expense and transfers to this account will appear here."
          />
        </Card>
      ) : (
        <Card pad={false}>
          {ledger.map((row) => (
            <TransactionItem key={row.id} item={row} onLongPress={handleRemoveRow} />
          ))}
        </Card>
      )}

      {hasMore ? (
        <LargeButton
          title={loadingMore ? 'Loading…' : 'Load more'}
          icon={ReceiptText}
          onPress={() => void loadMore()}
          variant="outline"
          height={56}
          disabled={loadingMore}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  balance: {
    fontFamily: InterFonts.semibold,
    fontSize: 34,
    marginTop: Spacing.one,
  },
  editCard: {
    gap: Spacing.two,
  },
  actions: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginTop: Spacing.three,
  },
  actionButton: {
    flex: 1,
  },
});
