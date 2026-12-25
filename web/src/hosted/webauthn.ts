import { type Bytes, b64url, fromB64url } from '../e2ee';
import { HostedFlowError } from './errors';
import type { CreationOptionsJSON, CredentialJSON, RequestOptionsJSON } from './transport';

type Attachment = 'platform' | 'cross-platform' | null;
export type Registration = { credentialId: Bytes; attachment: Attachment; prfEnabled: boolean; response: CredentialJSON };
export type Assertion = { credentialId: Bytes; attachment: Attachment; prf: Bytes | null; response: CredentialJSON };
type PrfRequest = { eval?: Uint8Array; byCredential?: Record<string, Uint8Array> };

export interface Authenticator {
  create(options: CreationOptionsJSON, prf: PrfRequest): Promise<Registration>;
  get(options: RequestOptionsJSON, prf: PrfRequest): Promise<Assertion>;
  forget?(rpId: string | undefined, credentialId: Bytes): Promise<void>;
}

type SignalApi = { signalUnknownCredential?(o: { rpId: string; credentialId: string }): Promise<void> };
type CredentialsLike = { create(o: CredentialCreationOptions): Promise<Credential | null>; get(o: CredentialRequestOptions): Promise<Credential | null> };
type PrfOutputs = { enabled?: boolean; results?: { first?: BufferSource } };
const bytes = (b: BufferSource): Bytes => new Uint8Array(ArrayBuffer.isView(b) ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b.slice(0)) as Bytes;
const b64 = (b: BufferSource | null | undefined) => (b ? b64url(bytes(b)) : undefined);
const descriptor = (d: { id: string; transports?: string[] }): PublicKeyCredentialDescriptor => ({ type: 'public-key', id: fromB64url(d.id), ...(d.transports ? { transports: d.transports as AuthenticatorTransport[] } : {}) });
function prfInputs(prf: PrfRequest): AuthenticationExtensionsClientInputs {
  const values = (first: Uint8Array) => ({ first: first as Bytes });
  return { prf: { ...(prf.eval ? { eval: values(prf.eval) } : {}), ...(prf.byCredential ? { evalByCredential: Object.fromEntries(Object.entries(prf.byCredential).map(([id, salt]) => [id, values(salt)])) } : {}) } } as AuthenticationExtensionsClientInputs;
}
function attachmentOf(credential: PublicKeyCredential): Attachment {
  const a = credential.authenticatorAttachment;
  return a === 'platform' || a === 'cross-platform' ? a : null;
}
function publicKeyCredential(value: Credential | null): PublicKeyCredential {
  if (!value || value.type !== 'public-key') throw new Error('The passkey prompt returned no credential.');
  return value as PublicKeyCredential;
}
const defined = (fields: Record<string, string | string[] | undefined>) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
const prfOutputs = (credential: PublicKeyCredential) => (credential.getClientExtensionResults() as { prf?: PrfOutputs }).prf;

export class BrowserAuthenticator implements Authenticator {
  constructor(private readonly credentials: CredentialsLike = navigator.credentials) {}

  async forget(rpId: string | undefined, credentialId: Bytes): Promise<void> {
    const signal = (globalThis.PublicKeyCredential as unknown as SignalApi | undefined)?.signalUnknownCredential;
    if (signal) await signal.call(globalThis.PublicKeyCredential, { rpId: rpId ?? location.hostname, credentialId: b64url(credentialId) });
  }

  async create(options: CreationOptionsJSON, prf: PrfRequest): Promise<Registration> {
    const made = this.credentials.create({ publicKey: {
      ...(options as unknown as PublicKeyCredentialCreationOptions),
      challenge: fromB64url(options.challenge), user: { ...options.user, id: fromB64url(options.user.id) },
      excludeCredentials: (options.excludeCredentials ?? []).map(descriptor),
      extensions: prfInputs(prf),
    } });
    const credential = publicKeyCredential(await made.catch(e => { throw (e as Error)?.name === 'InvalidStateError' ? new HostedFlowError('passkey_exists', 'This device already has a passkey for this account. Sign in with it.', e) : e; }));
    const r = credential.response as AuthenticatorAttestationResponse;
    return {
      credentialId: bytes(credential.rawId), attachment: attachmentOf(credential), prfEnabled: prfOutputs(credential)?.enabled === true,
      response: { id: credential.id, rawId: b64url(bytes(credential.rawId)), type: 'public-key', authenticatorAttachment: attachmentOf(credential), clientExtensionResults: {},
        response: defined({ clientDataJSON: b64(r.clientDataJSON), attestationObject: b64(r.attestationObject), transports: typeof r.getTransports === 'function' ? r.getTransports() : undefined }) },
    };
  }

  async get(options: RequestOptionsJSON, prf: PrfRequest): Promise<Assertion> {
    const credential = publicKeyCredential(await this.credentials.get({ publicKey: {
      ...(options as unknown as PublicKeyCredentialRequestOptions),
      challenge: fromB64url(options.challenge), allowCredentials: (options.allowCredentials ?? []).map(descriptor),
      userVerification: 'required', extensions: prfInputs(prf),
    } }));
    const r = credential.response as AuthenticatorAssertionResponse, first = prfOutputs(credential)?.results?.first;
    return {
      credentialId: bytes(credential.rawId), attachment: attachmentOf(credential), prf: first ? bytes(first) : null,
      response: { id: credential.id, rawId: b64url(bytes(credential.rawId)), type: 'public-key', authenticatorAttachment: attachmentOf(credential), clientExtensionResults: {},
        response: defined({ clientDataJSON: b64(r.clientDataJSON), authenticatorData: b64(r.authenticatorData), signature: b64(r.signature), userHandle: b64(r.userHandle) }) },
    };
  }
}
