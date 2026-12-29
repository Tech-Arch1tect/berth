package dataexport

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"

	"golang.org/x/crypto/pbkdf2"
)

type encryptedFile struct {
	Salt []byte `json:"salt"`
	IV   []byte `json:"iv"`
	Data []byte `json:"data"`
}

func encryptFile(contents []byte, password string) ([]byte, error) {
	salt := make([]byte, 32)
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	gcm, err := fileCipher(password, salt)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return json.Marshal(encryptedFile{Salt: salt, IV: nonce, Data: gcm.Seal(nil, nonce, contents, nil)})
}

func decryptFile(file []byte, password string) ([]byte, error) {
	var encrypted encryptedFile
	if err := json.Unmarshal(file, &encrypted); err != nil {
		return nil, ErrUnreadableFile
	}
	gcm, err := fileCipher(password, encrypted.Salt)
	if err != nil {
		return nil, err
	}
	if len(encrypted.IV) != gcm.NonceSize() {
		return nil, ErrUnreadableFile
	}
	contents, err := gcm.Open(nil, encrypted.IV, encrypted.Data, nil)
	if err != nil {
		return nil, ErrUnreadableFile
	}
	return contents, nil
}

func fileCipher(password string, salt []byte) (cipher.AEAD, error) {
	block, err := aes.NewCipher(pbkdf2.Key([]byte(password), salt, 100000, 32, sha256.New))
	if err != nil {
		return nil, err
	}
	return cipher.NewGCM(block)
}
