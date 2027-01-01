/**
 * lib/security/crypto.ts
 * Cifrado simétrico AES-256-GCM en servidor para secretos almacenados en BD
 * (como user_google_tokens.refresh_token).
 *
 * Formato versionado: enc:v1:<ivHex>:<authTagHex>:<ciphertextHex>
 * Variable de entorno requerida: GOOGLE_TOKEN_ENCRYPTION_KEY (64 chars hex o base64 de 32 bytes).
 */

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const ENCRYPTION_PREFIX = 'enc:v1:'
const ALGORITHM = 'aes-256-gcm'
const IV_LENGTH = 12
const KEY_LENGTH = 32

function getEncryptionKey(): Buffer {
  const raw = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY?.trim()
  if (!raw) {
    throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY no configurada o inválida')
  }

  // Aceptar 64 caracteres hexadecimales
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex')
  }

  // O base64 que decodifique exactamente a 32 bytes
  const decoded = Buffer.from(raw, 'base64')
  if (decoded.length === KEY_LENGTH) {
    return decoded
  }

  throw new Error('GOOGLE_TOKEN_ENCRYPTION_KEY no configurada o inválida')
}

export function hasEncryptionKey(): boolean {
  try {
    getEncryptionKey()
    return true
  } catch {
    return false
  }
}

/**
 * Cifra un token en texto plano usando AES-256-GCM.
 * Si el valor ya tiene prefijo enc:v1:, lo devuelve sin modificar.
 */
export function encryptToken(plaintext: string): string {
  if (plaintext.startsWith(ENCRYPTION_PREFIX)) {
    return plaintext
  }

  const key = getEncryptionKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv(ALGORITHM, key, iv)

  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  const authTag = cipher.getAuthTag()

  return `${ENCRYPTION_PREFIX}${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`
}

/**
 * Descifra un token almacenado en BD.
 * Retrocompatible con tokens antiguos guardados en texto plano.
 */
export function decryptToken(stored: string): { token: string; wasPlaintext: boolean } {
  if (!stored.startsWith(ENCRYPTION_PREFIX)) {
    return { token: stored, wasPlaintext: true }
  }

  const payload = stored.slice(ENCRYPTION_PREFIX.length)
  const parts = payload.split(':')
  if (parts.length !== 3) {
    throw new Error('Formato de token cifrado inválido')
  }

  const [ivHex, authTagHex, ciphertextHex] = parts
  if (!ivHex || !authTagHex || !ciphertextHex) {
    throw new Error('Componentes de token cifrado incompletos')
  }

  const key = getEncryptionKey()
  const iv = Buffer.from(ivHex, 'hex')
  const authTag = Buffer.from(authTagHex, 'hex')
  const ciphertext = Buffer.from(ciphertextHex, 'hex')

  const decipher = createDecipheriv(ALGORITHM, key, iv)
  decipher.setAuthTag(authTag)

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ])

  return { token: decrypted.toString('utf8'), wasPlaintext: false }
}
