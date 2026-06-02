// The tunable fusion knobs that make retrieval ablatable: topK, candidateK,
// rrfK, and the per-ranker weights. Each is a labelled number input wired to
// the lifted knob state in index.tsx. Defaults come from DEFAULT_KNOBS (the
// contract optionals: 8 / 30 / 60 / 1 / 1).

import { Flex, Text, TextField, Tooltip } from '@radix-ui/themes'
import type { SearchKnobs } from './hooks'

interface KnobDef {
  key: keyof SearchKnobs
  label: string
  hint: string
  step: number
  min: number
}

const KNOBS: KnobDef[] = [
  { key: 'topK', label: 'topK', hint: 'How many fused hits to return.', step: 1, min: 1 },
  {
    key: 'candidateK',
    label: 'candidateK',
    hint: 'Candidates each ranker contributes before fusion.',
    step: 1,
    min: 1
  },
  {
    key: 'rrfK',
    label: 'rrfK',
    hint: 'Reciprocal-rank-fusion damping constant (1 / (rrfK + rank)).',
    step: 1,
    min: 1
  },
  {
    key: 'denseWeight',
    label: 'denseWeight',
    hint: 'Weight on the dense (Voyage cosine) ranker in fusion.',
    step: 0.1,
    min: 0
  },
  {
    key: 'lexicalWeight',
    label: 'lexicalWeight',
    hint: 'Weight on the lexical (BM25) ranker in fusion.',
    step: 0.1,
    min: 0
  }
]

export interface FusionKnobsProps {
  knobs: SearchKnobs
  onChange: (knobs: SearchKnobs) => void
  disabled?: boolean
}

export function FusionKnobs({ knobs, onChange, disabled }: FusionKnobsProps): React.JSX.Element {
  return (
    <Flex gap="3" wrap="wrap">
      {KNOBS.map((def) => (
        <label key={def.key}>
          <Tooltip content={def.hint}>
            <Text
              size="1"
              color="gray"
              weight="medium"
              mb="1"
              style={{ display: 'block', cursor: 'help' }}
            >
              {def.label}
            </Text>
          </Tooltip>
          <TextField.Root
            size="2"
            type="number"
            step={def.step}
            min={def.min}
            disabled={disabled}
            value={String(knobs[def.key])}
            style={{ width: 110 }}
            onChange={(e) => {
              const next = Number(e.target.value)
              if (Number.isFinite(next)) onChange({ ...knobs, [def.key]: next })
            }}
          />
        </label>
      ))}
    </Flex>
  )
}
