// "Send from": pick which school WhatsApp number(s) a message goes out from.
// value = [] means automatic (any connected number, number 1 first, then number 2, …).

const phoneOf = (n) => (n.phone || n.me?.id?.split(/[:@]/)[0] || '');

// how many parents the chosen numbers can still message today
export function roomFor(numbers, value) {
  const pool = (numbers || []).filter((n) => n.status === 'open' && (!value.length || value.includes(n.id)));
  return { connected: pool.length, left: pool.reduce((a, n) => a + Math.max(0, n.leftToday ?? 0), 0) };
}

export default function NumberPicker({ numbers, value, onChange }) {
  if (!numbers || numbers.length < 2) return null; // one number: nothing to choose
  const auto = !value.length;
  const toggle = (id) => {
    const next = value.includes(id) ? value.filter((x) => x !== id) : [...value, id];
    onChange(next.length === numbers.length ? [] : next);
  };
  return (
    <div className="np">
      <div className="np-title">Send from</div>
      <button type="button" className={`np-opt ${auto ? 'on' : ''}`} onClick={() => onChange([])}>
        <span className="np-check" aria-hidden="true">{auto ? '✓' : ''}</span>
        <span className="grow">
          <span className="np-name">Any connected number</span>
          <span className="np-sub">Automatic: number 1 first, then the next, up to each number’s daily limit</span>
        </span>
      </button>
      {numbers.map((n) => {
        const on = value.includes(n.id);
        const live = n.status === 'open';
        return (
          <button type="button" key={n.id} className={`np-opt ${on ? 'on' : ''} ${live ? '' : 'off'}`} onClick={() => toggle(n.id)}>
            <span className="np-check" aria-hidden="true">{on ? '✓' : ''}</span>
            <span className="grow">
              <span className="np-name">{n.position}. {n.label}{phoneOf(n) ? <span className="np-phone"> · +{phoneOf(n)}</span> : null}</span>
              <span className="np-sub">
                {live ? <><b>{n.leftToday}</b> of {n.daily_limit} left today</> : <span className="np-bad">Not connected</span>}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
