import { DecryptCommand, EncryptCommand, KMSClient } from '@aws-sdk/client-kms';
import type { KmsAdapter } from '../types';

export interface AwsKmsOptions {
  keyId: string;
  client?: KMSClient;
}

export function createAwsKms({ keyId, client = new KMSClient({}) }: AwsKmsOptions): KmsAdapter {
  return {
    async encrypt(plaintext, encryptionContext) {
      const response = await client.send(
        new EncryptCommand({
          KeyId: keyId,
          Plaintext: plaintext,
          EncryptionContext: encryptionContext,
        }),
      );
      if (response.CiphertextBlob === undefined) {
        throw new Error('KMS Encrypt returned no ciphertext');
      }
      return Buffer.from(response.CiphertextBlob).toString('base64');
    },

    async decrypt(ciphertextBase64, encryptionContext) {
      const response = await client.send(
        new DecryptCommand({
          KeyId: keyId,
          CiphertextBlob: Buffer.from(ciphertextBase64, 'base64'),
          EncryptionContext: encryptionContext,
        }),
      );
      if (response.Plaintext === undefined) {
        throw new Error('KMS Decrypt returned no plaintext');
      }
      return new Uint8Array(response.Plaintext);
    },
  };
}
