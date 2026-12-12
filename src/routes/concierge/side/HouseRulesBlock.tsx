/** The concierge's guarantees in four lines (FR-05 catalogue-only, FR-06 drafts never redeem, expiry once, on topic). */
import s from '../Side.module.css';
import { SideBlock } from './SideBlock';

export function HouseRulesBlock() {
  return (
    <SideBlock id="rules" title="House rules">
      <ul className={s.rules}>
        <li>Suggests only catalogue items</li>
        <li>Drafts, never redeems</li>
        <li>Mentions expiring points once</li>
        <li>Stays on the subject of rewards</li>
      </ul>
    </SideBlock>
  );
}
