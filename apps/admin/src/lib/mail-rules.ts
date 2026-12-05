/**
 * Adressen, die es per Definition nicht gibt (RFC 2606/6761): example.com/.net/.org und die
 * Endungen .test, .example, .invalid, .localhost. Mails dorthin kämen nie an und schaden nur dem
 * Ruf unseres Mailversands – z. B. Demo-Abos im Demo-Shop (Sprint S5).
 */
const RESERVED =
  /@(?:[^@]+\.)?(?:example\.(?:com|net|org)|[^@]+\.(?:test|example|invalid|localhost))$/i;

export function isUndeliverable(address: string): boolean {
  const plain = /<([^>]+)>/.exec(address)?.[1] ?? address;
  return RESERVED.test(plain.trim());
}
