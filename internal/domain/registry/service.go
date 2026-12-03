package registry

import (
	"berth/internal/domain/compose"
	"berth/internal/domain/server"
	"berth/internal/pkg/crypto"
	"berth/internal/pkg/patterns"
	"errors"
	"fmt"

	"go.uber.org/zap"
	"gorm.io/gorm"
)

var ErrCredentialExists = errors.New("a registry credential already exists for this stack pattern, registry and image pattern")

var ErrCredentialRegistryChanged = errors.New("the registry of a credential cannot be changed; delete it and create a credential for the new registry")

type Service struct {
	db     *gorm.DB
	crypto *crypto.Crypto
	logger *zap.Logger
}

type RegistryCredential struct {
	Registry     string
	Username     string
	Password     string
	StackPattern string
	ImagePattern string
}

func NewService(db *gorm.DB, crypto *crypto.Crypto, logger *zap.Logger) *Service {
	return &Service{
		db:     db,
		crypto: crypto,
		logger: logger,
	}
}

func (s *Service) Logger() *zap.Logger {
	return s.logger
}

// CreateCredential creates a new registry credential with encrypted password
func (s *Service) CreateCredential(serverID uint, stackPattern, registryURL, imagePattern, username, password string) (*server.ServerRegistryCredential, error) {
	registryURL = compose.NormalizeRegistryURL(registryURL)
	s.logger.Info("creating registry credential",
		zap.Uint("server_id", serverID),
		zap.String("stack_pattern", stackPattern),
		zap.String("registry_url", registryURL),
		zap.String("image_pattern", imagePattern),
		zap.String("username", username),
	)

	if stackPattern == "" {
		return nil, errors.New("stack pattern is required")
	}
	if registryURL == "" {
		return nil, errors.New("registry URL is required")
	}
	if username == "" {
		return nil, errors.New("username is required")
	}
	if password == "" {
		return nil, errors.New("password is required")
	}

	var existing server.ServerRegistryCredential
	err := s.db.Where("server_id = ? AND stack_pattern = ? AND registry_url = ? AND image_pattern = ?", serverID, stackPattern, registryURL, imagePattern).First(&existing).Error
	if err == nil {
		s.logger.Warn("registry credential already exists",
			zap.Uint("server_id", serverID),
			zap.String("stack_pattern", stackPattern),
			zap.String("registry_url", registryURL),
		)
		return nil, ErrCredentialExists
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		s.logger.Error("failed to check existing credential",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("stack_pattern", stackPattern),
			zap.String("registry_url", registryURL),
		)
		return nil, err
	}

	// Encrypt password
	encryptedPassword, err := s.crypto.Encrypt(password)
	if err != nil {
		s.logger.Error("failed to encrypt password",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("stack_pattern", stackPattern),
			zap.String("registry_url", registryURL),
		)
		return nil, fmt.Errorf("failed to encrypt password: %w", err)
	}

	credential := server.ServerRegistryCredential{
		ServerID:     serverID,
		StackPattern: stackPattern,
		RegistryURL:  registryURL,
		ImagePattern: imagePattern,
		Username:     username,
		Password:     encryptedPassword,
	}

	if err := s.db.Create(&credential).Error; err != nil {
		s.logger.Error("failed to create registry credential",
			zap.Error(err),
			zap.Uint("server_id", serverID),
			zap.String("stack_pattern", stackPattern),
			zap.String("registry_url", registryURL),
		)
		return nil, err
	}

	s.logger.Info("registry credential created successfully",
		zap.Uint("credential_id", credential.ID),
		zap.Uint("server_id", serverID),
		zap.String("stack_pattern", stackPattern),
		zap.String("registry_url", registryURL),
	)

	return &credential, nil
}

// UpdateCredential updates an existing registry credential
func (s *Service) UpdateCredential(credID uint, stackPattern, registryURL, imagePattern, username, password string) (*server.ServerRegistryCredential, error) {
	s.logger.Info("updating registry credential",
		zap.Uint("credential_id", credID),
	)

	var credential server.ServerRegistryCredential
	if err := s.db.First(&credential, credID).Error; err != nil {
		s.logger.Error("failed to find credential for update",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, err
	}

	if stackPattern != "" {
		credential.StackPattern = stackPattern
	}

	if registryURL != "" {
		normalised := compose.NormalizeRegistryURL(registryURL)
		if normalised != compose.NormalizeRegistryURL(credential.RegistryURL) {
			return nil, ErrCredentialRegistryChanged
		}
		credential.RegistryURL = normalised
	}

	if imagePattern != "" {
		credential.ImagePattern = imagePattern
	}

	if username != "" {
		credential.Username = username
	}

	if password != "" {
		encryptedPassword, err := s.crypto.Encrypt(password)
		if err != nil {
			s.logger.Error("failed to encrypt password during update",
				zap.Error(err),
				zap.Uint("credential_id", credID),
			)
			return nil, fmt.Errorf("failed to encrypt password: %w", err)
		}
		credential.Password = encryptedPassword
	}

	var existing server.ServerRegistryCredential
	err := s.db.Where("server_id = ? AND stack_pattern = ? AND registry_url = ? AND image_pattern = ? AND id != ?", credential.ServerID, credential.StackPattern, credential.RegistryURL, credential.ImagePattern, credential.ID).First(&existing).Error
	if err == nil {
		s.logger.Warn("registry credential already exists",
			zap.Uint("credential_id", credID),
			zap.Uint("server_id", credential.ServerID),
			zap.String("stack_pattern", credential.StackPattern),
			zap.String("registry_url", credential.RegistryURL),
		)
		return nil, ErrCredentialExists
	}
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		s.logger.Error("failed to check existing credential",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, err
	}

	if err := s.db.Save(&credential).Error; err != nil {
		s.logger.Error("failed to update registry credential",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, err
	}

	s.logger.Info("registry credential updated successfully",
		zap.Uint("credential_id", credID),
	)

	return &credential, nil
}

// DeleteCredential deletes a registry credential
func (s *Service) DeleteCredential(credID uint) error {
	s.logger.Info("deleting registry credential",
		zap.Uint("credential_id", credID),
	)

	var credential server.ServerRegistryCredential
	if err := s.db.First(&credential, credID).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			s.logger.Warn("no credential found to delete",
				zap.Uint("credential_id", credID),
			)
			return gorm.ErrRecordNotFound
		}
		s.logger.Error("failed to fetch registry credential for deletion",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return err
	}

	if err := s.db.Delete(&credential).Error; err != nil {
		s.logger.Error("failed to delete registry credential",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return err
	}

	s.logger.Info("registry credential deleted successfully",
		zap.Uint("credential_id", credID),
	)

	return nil
}

// GetCredentials retrieves all credentials for a server (with masked passwords)
func (s *Service) GetCredentials(serverID uint) ([]server.ServerRegistryCredential, error) {
	var credentials []server.ServerRegistryCredential
	err := s.db.Where("server_id = ?", serverID).Find(&credentials).Error
	if err != nil {
		s.logger.Error("failed to get credentials for server",
			zap.Error(err),
			zap.Uint("server_id", serverID),
		)
		return nil, err
	}

	return credentials, nil
}

// GetCredential retrieves a specific credential by ID
func (s *Service) GetCredential(credID uint) (*server.ServerRegistryCredential, error) {
	var credential server.ServerRegistryCredential
	err := s.db.First(&credential, credID).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, gorm.ErrRecordNotFound
		}
		s.logger.Error("failed to get credential",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, err
	}

	return &credential, nil
}

// GetDecryptedCredentialByID retrieves and decrypts a credential by ID
func (s *Service) GetDecryptedCredentialByID(credID uint) (*RegistryCredential, error) {
	var credential server.ServerRegistryCredential
	err := s.db.First(&credential, credID).Error
	if err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil, gorm.ErrRecordNotFound
		}
		s.logger.Error("failed to get credential by ID",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, err
	}

	decryptedPassword, err := s.crypto.Decrypt(credential.Password)
	if err != nil {
		s.logger.Error("failed to decrypt password",
			zap.Error(err),
			zap.Uint("credential_id", credID),
		)
		return nil, fmt.Errorf("failed to decrypt password: %w", err)
	}

	return &RegistryCredential{
		Registry: credential.RegistryURL,
		Username: credential.Username,
		Password: decryptedPassword,
	}, nil
}

func (s *Service) GetCredentialsForStack(serverID uint, stackName string) ([]server.ServerRegistryCredential, error) {
	var credentials []server.ServerRegistryCredential
	err := s.db.Where("server_id = ?", serverID).Find(&credentials).Error
	if err != nil {
		return nil, err
	}

	var matched []server.ServerRegistryCredential
	for _, cred := range credentials {
		if patterns.Matches(stackName, cred.StackPattern) {
			matched = append(matched, cred)
		}
	}

	return matched, nil
}

func (s *Service) DecryptedCredentialsForStack(serverID uint, stackName string) ([]RegistryCredential, error) {
	matched, err := s.GetCredentialsForStack(serverID, stackName)
	if err != nil {
		return nil, err
	}
	credentials := make([]RegistryCredential, 0, len(matched))
	for _, cred := range matched {
		password, err := s.crypto.Decrypt(cred.Password)
		if err != nil {
			return nil, fmt.Errorf("failed to decrypt the password of registry credential %d: %w", cred.ID, err)
		}
		credentials = append(credentials, RegistryCredential{
			Registry:     cred.RegistryURL,
			Username:     cred.Username,
			Password:     password,
			StackPattern: cred.StackPattern,
			ImagePattern: cred.ImagePattern,
		})
	}
	return credentials, nil
}
