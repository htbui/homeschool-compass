import { useState } from 'react';

import { formatDate } from '@/lib/dates';
import { checkedLabel, CONFIDENCE_LABEL, FIT_LABEL, mayBeOutOfDate, nextReminderDate, sourceHost, type ResourceReminder } from '@/lib/resources/curated';
import { deadlineDate, type ResourceEntry } from '@/lib/resources';
import type { DateKey } from '@/lib/types';
import { openLink } from '@/services/links';
import { Button, Card, Pill, Row, space, Stack, T, useColors } from '@/ui';

const day = (d: DateKey) => formatDate(d, { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * One curated program or benefit: what it's worth, who qualifies, whether a homeschooler can
 * use it as-is, deadlines, the next step, its sources, when it was last checked and how sure
 * we are. Save it, or set "Remind me" before its next window or deadline.
 */
export function ResourceCard({ entry: e, today, saved, reminder, onSave, onRemind, highlight }: {
  entry: ResourceEntry;
  today: DateKey;
  saved: boolean;
  reminder?: ResourceReminder;
  onSave: () => void;
  onRemind: () => void;
  highlight?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(!!highlight);
  const fit = FIT_LABEL[e.homeschoolFit];
  const next = nextReminderDate(e, today);
  const stale = mayBeOutOfDate(e, today);
  return (
    <Card tint={highlight ? c.primarySoft : undefined} label={e.title}>
      <T v="heading">{e.title}</T>
      <Row wrap gap={6}>
        <Pill text={fit.text} tone={fit.tone} />
        <Pill text={e.amount.length > 60 ? `${e.amount.slice(0, 57)}…` : e.amount} tone="primary" />
        {next ? <Pill text={`📅 ${next.what === 'opens' ? 'Opens' : next.what === 'closes' ? 'Closes' : 'Due'} ${day(next.on)}`} tone="accent" /> : null}
      </Row>
      <T>{e.summary}</T>
      {open ? (
        <Stack gap={space.sm}>
          <T v="label">Who qualifies</T>
          <T v="caption">{e.whoQualifies}</T>
          {e.deadlines.length ? (
            <>
              <T v="label">Dates</T>
              {e.deadlines.map((d, i) => (
                <T key={`${d.label}-${i}`} v="caption">
                  • {d.label}
                  {d.opens && d.closes ? ` (${day(d.opens)} – ${day(d.closes)})` : deadlineDate(d) ? ` (${day(deadlineDate(d)!)})` : ''}
                  {d.recurring === 'annual' ? ' · every year' : ''}
                  {d.note ? ` · ${d.note}` : ''}
                </T>
              ))}
            </>
          ) : null}
          {e.notes ? (
            <>
              <T v="label">Good to know</T>
              <T v="caption">{e.notes}</T>
            </>
          ) : null}
          <T v="label">Sources</T>
          <Row wrap gap={6}>
            {e.sources.map((u) => (
              <Button key={u} size="sm" kind="ghost" title={`${sourceHost(u)} ↗`} accessibilityLabel={`Source: ${sourceHost(u)}`} onPress={() => openLink(u)} />
            ))}
          </Row>
          <T v="caption" muted>{CONFIDENCE_LABEL[e.confidence]}{e.programYear ? ` · for ${e.programYear}` : ''}</T>
        </Stack>
      ) : null}
      <T v="caption" muted>
        {checkedLabel(e)} · {e.confidence} confidence
      </T>
      {stale ? <T v="caption" color={c.accentInk}>⚠️ This may be out of date: it’s past its regular re-check. Confirm with the source before you rely on it.</T> : null}
      <Row wrap gap={6}>
        <Button size="sm" title={`${e.nextStep.action} ↗`} onPress={() => openLink(e.nextStep.url)} accessibilityLabel={`Next step: ${e.nextStep.action}`} />
        <Button size="sm" kind="secondary" title={saved ? '★ Saved' : '☆ Save'} accessibilityLabel={saved ? `Unsave ${e.title}` : `Save ${e.title}`} onPress={onSave} />
        {next || reminder ? (
          <Button
            size="sm"
            kind="secondary"
            title={reminder ? `⏰ Reminder on ${formatDate(reminder.remindOn, { month: 'short', day: 'numeric' })}` : '⏰ Remind me'}
            accessibilityLabel={reminder ? `Cancel the reminder for ${e.title}` : `Remind me about ${e.title}`}
            onPress={onRemind}
          />
        ) : null}
        <Button size="sm" kind="ghost" title={open ? 'Less' : 'Details'} accessibilityLabel={open ? `Hide details for ${e.title}` : `Details for ${e.title}`} onPress={() => setOpen(!open)} />
      </Row>
    </Card>
  );
}
