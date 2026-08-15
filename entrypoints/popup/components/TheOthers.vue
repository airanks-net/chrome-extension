<template>
  <div class="air-others">
    <a
      v-if="phrasesCount > 0"
      data-testid="phrases-link"
      class="air-others__count-link"
      :href="`https://airanks.net/d/${hostname}/phrases`"
      target="_blank"
      rel="noopener"
      :title="`cited in AI answers for ${phrasesCount} tracked phrases — see them ↗`"
    >
      <strong class="tabular-nums">{{ phrasesCount }}</strong> phrases
    </a>
    <span v-if="phrasesCount > 0 && brandsCount > 0" class="air-others__sep"> · </span>
    <a
      v-if="brandsCount > 0"
      data-testid="brands-link"
      class="air-others__count-link"
      :href="`https://airanks.net/d/${hostname}/brands`"
      target="_blank"
      rel="noopener"
      :title="`appears alongside ${brandsCount} brands — see them ↗`"
    >
      <strong class="tabular-nums">{{ brandsCount }}</strong> brands
    </a>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  phrasesCount: number;
  brandsCount: number;
  hostname: string;
}>();
</script>

<style scoped>
/* design.md feedback: the AI-access dot row and the dataset version tag both moved out of
   the bar entirely (dots + dataset tag now live only in the File Report dropdown) — this
   zone is just the two linked counts now, one line, no wrap.
   Deliberately NOT display: flex on this outer box — text-overflow: ellipsis only truncates
   a block/inline-block's own line-wrapped content; on a flex container it's a documented
   no-op (the box still lays out via flexbox and hard-clips instead), which is exactly how a
   prior round shipped a mid-glyph cut ("2" sliced in half) while the computed style still
   reported `ellipsis`. This stays a plain block box, and the links inside stay plain
   `inline` too: an atomic inline-level child (inline-flex/inline-block) is NOT ellipsized by
   the parent — Chrome hard-clips it mid-glyph exactly like the flex-container bug (shipped
   again 2026-08-12 as "12 phras" in the hydrating state). The `·` separator is a literal
   space-padded text node so no flex `gap` is needed for spacing. */
.air-others {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  color: var(--air-text-muted);
  font-size: 11px;
  white-space: nowrap;
  /* Under real squeeze (e.g. a hydrating domain: the gauge's non-shrinking "measuring…"
     caption plus the file-report trigger can legitimately leave this zone less room than
     "N phrases · N brands" wants) this is the zone built to give — it clips within its own
     box, never past it, with an ellipsis rather than an abrupt mid-word cut. */
  text-overflow: ellipsis;
}

.air-others__count-link {
  /* Plain inline: the template's own space between <strong>{{ count }}</strong> and
     " phrases"/" brands" renders naturally (no gap needed), and the parent's ellipsis can
     truncate through the link's text. Inline padding grows the tap target to ~24px without
     changing the line box (it only extends the clickable/paint area). */
  padding-block: 5px;
  vertical-align: middle;
  color: var(--air-text-muted);
  text-decoration: none;
}

.air-others__count-link:hover {
  color: var(--air-green);
  text-decoration: underline;
}

.air-others__count-link:focus-visible {
  outline: 2px solid var(--air-green);
}

.air-others__count-link strong {
  color: var(--air-text);
}
</style>
