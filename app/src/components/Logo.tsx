import big from '../brand/logo.svg';
import small from '../brand/logo-small.svg';

/** The app's logo. Change it in `src/brand`, then run `node brand/make-logo.mjs`. */
export function Logo({ size }: { size: number }) {
  return <img className="logo" src={size <= 32 ? small : big} width={size} height={size} alt="" draggable={false} />;
}
