<script setup lang="ts">
/** ? or F1: every key, made from the same list the keys themselves use. */
import { useLayer } from "../composables/useLayer.ts";
import { chordText, COMMANDS, FORM_KEYS, type KeyGroup } from "../lib/keys.ts";
import { helpOpen } from "../lib/ui.ts";

useLayer({ dialog: true, actions: () => ({}) });

const groups = (["Anywhere", "Lists of entries", "An entry"] satisfies KeyGroup[]).map((name) => ({
  name: name as string,
  rows: COMMANDS.filter((command) => command.group === name).map(
    (command) => [command.chords.map(chordText).join(" or "), command.help] as const,
  ),
}));
const all = [...groups, { name: "The entry form", rows: [...FORM_KEYS] }];
</script>

<template>
  <q-dialog v-model="helpOpen">
    <q-card class="dialog dialog--wide">
      <q-card-section>
        <h2 class="dialog__title">Keys</h2>
        <div class="keys">
          <section v-for="group in all" :key="group.name">
            <h3>{{ group.name }}</h3>
            <table>
              <tbody>
                <tr v-for="[key, label] in group.rows" :key="key">
                  <th scope="row">
                    <kbd class="key">{{ key }}</kbd>
                  </th>
                  <td>{{ label }}</td>
                </tr>
              </tbody>
            </table>
          </section>
        </div>
        <p class="muted">
          Ctrl+A saves or approves from inside a text box too, as in Tally. Holding a key down never
          approves, rejects or deletes twice.
        </p>
      </q-card-section>
      <q-card-actions align="right">
        <q-btn v-close-popup flat no-caps label="Close" />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>
