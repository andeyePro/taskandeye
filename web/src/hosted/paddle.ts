import type { Checkout } from './billing';

type PaddleEvent = { name?: string; data?: { transaction_id?: string; totals?: { total?: number }; customer?: { email?: string }; custom_data?: { claim?: string } | null } };
type PaddleJs = {
  Environment: { set(name: 'sandbox'): void };
  Initialize(options: { token: string; eventCallback?: (event: PaddleEvent) => void }): void;
  Checkout: { open(options: { items: { priceId: string; quantity: number }[]; customData: CustomData; settings: { displayMode: 'overlay' } }): void; close(): void };
};
type CustomData = { account_id: string; kind?: 'credit' } | { account_id?: string; kind: 'gift'; claim: string };
type CheckoutEnds = { paid(transaction: string, total: number | undefined, email: string | undefined, claim: string | undefined): void; closed(): void; failed(): void };
const SOURCE = 'https://cdn.paddle.com/paddle/v2/paddle.js';
let loaded: Promise<PaddleJs> | null = null, ends: CheckoutEnds | null = null;

function heard(event: PaddleEvent): void {
  const now = ends;
  if (!now || !['checkout.completed', 'checkout.closed', 'checkout.error'].includes(event.name ?? '')) return;
  ends = null;
  if (event.name === 'checkout.completed') now.paid(event.data!.transaction_id!, event.data!.totals?.total, event.data!.customer?.email, event.data!.custom_data?.claim);
  else if (event.name === 'checkout.closed') now.closed();
  else now.failed();
}

function load(view: Checkout): Promise<PaddleJs> {
  loaded ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = SOURCE; script.async = true;
    script.onload = () => {
      const paddle = (window as unknown as { Paddle: PaddleJs }).Paddle;
      if (view.environment === 'sandbox') paddle.Environment.set('sandbox');
      paddle.Initialize({ token: view.client_token!, eventCallback: heard });
      resolve(paddle);
    };
    script.onerror = () => { loaded = null; script.remove(); reject(new Error('Paddle’s script could not be loaded.')); };
    document.head.append(script);
  });
  return loaded;
}

export async function openCheckout(view: Checkout, priceId: string, customData: CustomData, how: CheckoutEnds, quantity = 1): Promise<void> {
  const paddle = await load(view);
  ends = how;
  paddle.Checkout.open({ items: [{ priceId, quantity }], customData, settings: { displayMode: 'overlay' } });
}

export async function openPaymentLink(view: Checkout, how: CheckoutEnds): Promise<void> {
  ends = how;
  await load(view);
}

export const closeCheckout = async (): Promise<void> => { (await loaded)?.Checkout.close(); };
