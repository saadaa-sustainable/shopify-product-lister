export interface CardFaceProps {
  /** Big value line: "₹500", "Any ₹". */
  value: string
  /** Program name under the value. */
  name: string
  /** Masked code, bottom left: "•••• •••• ab12". */
  code: string
  /** Validity, bottom right: "60 days", "No expiry". */
  validity: string
  /** Yellow Sagun face (default) or the cream manual face. */
  variant?: 'sagun' | 'manual'
  /** Font size in px; the whole face is 20em × 12.5em. */
  size?: number
  /** Accessible name; without it the face is decorative. */
  label?: string
}

/** The Saadaa gift card face (approved spec .gcf): one em-scaled object reused at every size —
 *  wordmark, GIFT CARD, big value, name, dashed tear line with side notches, masked code, validity. */
export default function CardFace({ value, name, code, validity, variant = 'sagun', size = 15, label }: CardFaceProps) {
  return (
    <span className="gcf-wrap" style={{ fontSize: size }} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      <span className={variant === 'manual' ? 'gcf gcf--manual' : 'gcf'}>
        <span className="gcf-tear" />
        <span className="gcf-top"><span className="gcf-brand">सादा | SAADAA</span><span className="gcf-kind">Gift card</span></span>
        <span className="gcf-mid"><span className="gcf-val">{value}</span><span className="gcf-name">{name}</span></span>
        <span className="gcf-bot"><span className="gcf-code">{code}</span><span className="gcf-kind">{validity}</span></span>
      </span>
    </span>
  )
}
