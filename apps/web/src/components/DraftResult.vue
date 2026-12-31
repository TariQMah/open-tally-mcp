<script setup lang="ts">
/** What happened to an entry that is no longer waiting. */
import type { Draft } from "@otm/shared";

import { notInTally, savedDifferently } from "../lib/format.ts";
import MessageBox from "./MessageBox.vue";

defineProps<{ draft: Draft }>();
</script>

<template>
  <MessageBox v-if="savedDifferently(draft)" kind="warning" class="q-mt-sm">
    <strong>Saved in Tally, but not exactly as asked. Check it in Tally.</strong>
    <div>{{ draft.tallyResult?.message }}</div>
  </MessageBox>
  <MessageBox v-else-if="draft.status === 'posted'" kind="success" class="q-mt-sm">
    <strong>Saved in Tally.</strong> {{ draft.tallyResult?.message }}
    <span v-if="draft.tallyResult?.voucherNumber">
      Voucher number {{ draft.tallyResult.voucherNumber }}.
    </span>
  </MessageBox>
  <MessageBox v-else-if="draft.status === 'failed'" kind="error" class="q-mt-sm">
    <strong>This entry was not completed.</strong>
    {{ draft.tallyResult?.message }}
    <div>
      Read the reason above and correct the cause. Then ask your AI app to prepare the entry again.
      If you are unsure whether anything was saved, look in Tally first.
    </div>
  </MessageBox>
  <MessageBox v-else-if="notInTally(draft)" kind="warning" class="q-mt-sm">
    <strong>Nothing was saved.</strong> Tally stopped answering, so it was checked afterwards: this
    entry is not there. You can approve it again or reject it.
  </MessageBox>
  <MessageBox v-else-if="draft.status === 'unknown'" kind="warning" class="q-mt-sm">
    <strong>We do not know whether this was saved. Do not enter it again yet.</strong>
    <div>{{ draft.tallyResult?.message }}</div>
    <div>
      Open the entry here and choose “Check Tally and finish”. Tally is looked at first, so the
      entry is not saved twice. You can also look in the Day Book of {{ draft.company }} yourself.
    </div>
  </MessageBox>
  <MessageBox v-else-if="draft.status === 'approved' || draft.status === 'posting'" class="q-mt-sm">
    Approved. It is being saved in Tally. Do not enter it again.
  </MessageBox>
  <MessageBox v-else-if="draft.status === 'rejected'" class="q-mt-sm">
    Rejected. Nothing was changed in Tally. {{ draft.tallyResult?.message }}
  </MessageBox>
</template>
