import { View } from 'react-native';

import { splitProblem } from '@/lib/programs';
import { setShare, toggleSubject } from '@/lib/resources/split';
import { SUBJECT_LIST, SUBJECTS } from '@/lib/subjects';
import type { SubjectShare } from '@/lib/types';
import { Chip, Field, Row, space, T, useColors } from '@/ui';

const CHOICES = SUBJECT_LIST.filter((s) => s !== 'free_play' && s !== 'other');

/** Pick up to 6 subjects for a program's hours; they split evenly and the percents can be changed. */
export function SplitEditor({ value, onChange, suggested }: { value: SubjectShare[]; onChange: (v: SubjectShare[]) => void; suggested?: SubjectShare[] }) {
  const c = useColors();
  const problem = splitProblem(value);
  const chosen = value.map((s) => s.subject);
  return (
    <View style={{ gap: space.sm }}>
      <Row wrap gap={6}>
        {CHOICES.map((s) => (
          <Chip key={s} role="checkbox" label={`${SUBJECTS[s].icon} ${SUBJECTS[s].label}`} selected={chosen.includes(s)} onPress={() => onChange(toggleSubject(value, s))} />
        ))}
      </Row>
      {value.length ? (
        <Row wrap gap={space.md}>
          {value.map((s) => (
            <View key={s.subject} style={{ width: 130 }}>
              <Field label={`${SUBJECTS[s.subject].label} %`} keyboardType="number-pad" maxLength={3} value={String(s.percent)} onChangeText={(t) => onChange(setShare(value, s.subject, Number(t.replace(/\D/g, '') || 0)))} />
            </View>
          ))}
        </Row>
      ) : (
        <T v="caption" muted>No subjects picked: the time counts as “Other”.</T>
      )}
      {suggested?.length && JSON.stringify(suggested) !== JSON.stringify(value) ? (
        <Row>
          <Chip label="↺ Use the organizer’s suggestion" onPress={() => onChange(suggested)} />
        </Row>
      ) : null}
      {problem ? <T v="caption" color={c.danger}>Needs {problem}.</T> : null}
    </View>
  );
}
