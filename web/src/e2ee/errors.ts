type E2eeErrorCode = 'aead' | 'signature' | 'format' | 'eid_mismatch' | 'nonce_reuse' | 'recovery_key' | 'certificate' | 'unsupported';
export class E2eeError extends Error {
  constructor(readonly code: E2eeErrorCode, message: string) { super(message); this.name = 'E2eeError'; }
}
export class AeadError extends E2eeError { constructor(message = 'Decryption failed: the key or the associated data does not match.') { super('aead', message); this.name = 'AeadError'; } }
export class SignatureError extends E2eeError { constructor(message = 'The envelope signature does not verify.') { super('signature', message); this.name = 'SignatureError'; } }
export class FormatError extends E2eeError { constructor(message: string) { super('format', message); this.name = 'FormatError'; } }
export class EidMismatchError extends E2eeError { constructor() { super('eid_mismatch', 'The envelope id does not match its decrypted payload (§6.3).'); this.name = 'EidMismatchError'; } }
export class NonceReuseError extends E2eeError { constructor() { super('nonce_reuse', 'This salt or nonce was already used with this key; refusing to encrypt.'); this.name = 'NonceReuseError'; } }
export class RecoveryKeyError extends E2eeError { constructor(message: string) { super('recovery_key', message); this.name = 'RecoveryKeyError'; } }
export class CertificateError extends E2eeError { constructor(message = 'The directory certificate does not verify (§4.6).') { super('certificate', message); this.name = 'CertificateError'; } }
export class UnsupportedError extends E2eeError { constructor(primitive: string) { super('unsupported', `This browser does not provide ${primitive} in WebCrypto.`); this.name = 'UnsupportedError'; } }
