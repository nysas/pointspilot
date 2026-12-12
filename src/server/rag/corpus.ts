import type { RewardCategory } from '../../types';
import type { PolicyIntent } from './intent';

export interface Passage {
  title: string;
  text: string;
  category?: RewardCategory;
  intent?: PolicyIntent;
  relatedIntent?: PolicyIntent;
  hindi?: string;
}

export const POLICY_REVISION = '2026-12';

// Each short policy paragraph is indexed as an independent passage.
export const passages: Passage[] = [
  {
    title: 'Returns and replacements',
    intent: 'returns',
    text: 'For damaged, faulty or incorrect physical rewards, contact rewards support within 7 days of delivery. Keep the packaging and include the order reference. Change-of-mind returns are unavailable.',
    hindi:
      'क्षतिग्रस्त, खराब या गलत सामान मिलने पर डिलीवरी के 7 दिनों के भीतर रिवॉर्ड सहायता से संपर्क करें। पैकेजिंग रखें और ऑर्डर का रेफ़रेंस दें। मन बदलने पर सामान वापस नहीं किया जा सकता।',
  },
  {
    title: 'Redemption cancellation',
    intent: 'cancellation',
    text: 'Ask rewards support about cancelling a physical order before dispatch. Confirmed digital codes and booked experiences follow their category policy. If a cancellation is approved, eligible points are returned.',
  },
  {
    title: 'Reward delivery',
    intent: 'delivery',
    text: 'Use the catalogue delivery estimate for the reward. Physical rewards ship to eligible Indian PIN codes. Digital rewards arrive by email. Check spam before contacting rewards support about a missing code.',
  },
  {
    title: 'Points expiry',
    intent: 'expiry',
    text: 'Expiring points are used first on redemption. Unused points lapse on their scheduled expiry date. See the wallet for the current points and expiry date.',
  },
  {
    title: 'Travel rewards',
    category: 'travel',
    text: 'Travel vouchers are subject to partner availability and blackout dates. Review the booking conditions before confirming. Airline taxes and extras may be payable separately.',
  },
  {
    title: 'Electronics warranty',
    intent: 'warranty',
    category: 'electronics',
    text: 'For a fault during the manufacturer warranty period, contact the brand with the redemption receipt. For an item damaged on arrival, use the rewards returns and replacement policy.',
  },
  {
    title: 'Dining rewards',
    category: 'dining',
    text: 'Check eligible outlets, voucher validity and reservation rules before dining. Unused voucher value cannot be exchanged for cash. Ask the outlet to confirm dietary accommodations.',
  },
  {
    title: 'Gift card rules',
    intent: 'cancellation',
    relatedIntent: 'returns',
    category: 'gift-cards',
    text: 'Gift card codes are delivered by email and are non-refundable once issued. Use them before the partner expiry date. Combining codes, partial use and eligible purchases vary by partner.',
  },
  {
    title: 'Home and kitchen returns',
    intent: 'returns',
    category: 'home',
    text: 'For a kitchen appliance such as an air fryer, contact rewards support within 7 days of arrival if it is damaged, faulty or incorrect. Keep the packaging for inspection. Change-of-mind returns are unavailable.',
    hindi:
      'एयर फ्रायर जैसे रसोई के उपकरण के खराब, क्षतिग्रस्त या गलत मिलने पर डिलीवरी के 7 दिनों के भीतर रिवॉर्ड सहायता से संपर्क करें। जाँच के लिए पैकेजिंग रखें। मन बदलने पर सामान वापस नहीं किया जा सकता।',
  },
  {
    title: 'Fashion exchanges',
    intent: 'exchange',
    category: 'fashion',
    text: 'Ask rewards support about a size exchange within 7 days of receipt. Keep the reward unworn with tags attached. Exchanges depend on stock.',
  },
  {
    title: 'Experience rescheduling',
    intent: 'reschedule',
    category: 'experiences',
    text: 'Request a new date through the experience partner at least 48 hours before the booking. Rescheduling depends on availability. Missed appointments normally forfeit the booking.',
  },
];
