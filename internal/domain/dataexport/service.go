package dataexport

import (
	"encoding/json"
	"fmt"
	"time"

	"berth/internal/domain/user"
	"berth/internal/pkg/crypto"

	"go.uber.org/zap"
	"gorm.io/gorm"
	"gorm.io/gorm/schema"
)

const fileVersion = "2.0"

type signInEnder interface {
	EndAllSignIns(tx *gorm.DB) error
}

type Service struct {
	db      *gorm.DB
	crypto  *crypto.Crypto
	signIns signInEnder
	logger  *zap.Logger
}

type fileContents struct {
	Version    string           `json:"version"`
	ExportedAt time.Time        `json:"exported_at"`
	Tables     map[string][]row `json:"tables"`
}

func NewService(db *gorm.DB, crypto *crypto.Crypto, signIns signInEnder, logger *zap.Logger) *Service {
	return &Service{db: db, crypto: crypto, signIns: signIns, logger: logger}
}

func (s *Service) ExportData(password string) ([]byte, error) {
	contents := fileContents{Version: fileVersion, ExportedAt: time.Now(), Tables: make(map[string][]row, len(carriedTables))}
	err := s.db.Transaction(func(tx *gorm.DB) error {
		for _, t := range carriedTables {
			sch, err := parseSchema(tx, t.model)
			if err != nil {
				return err
			}
			if contents.Tables[sch.Table], err = t.read(tx, sch, s.crypto.Decrypt); err != nil {
				return fmt.Errorf("failed to export %s: %w", sch.Table, err)
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}

	encoded, err := json.Marshal(contents)
	if err != nil {
		return nil, err
	}
	return encryptFile(encoded, password)
}

func (s *Service) ImportData(file []byte, password string) (ImportSummary, error) {
	if s.db.Name() != "sqlite" {
		return ImportSummary{}, ErrUnsupportedDatabase
	}
	decoded, err := decryptFile(file, password)
	if err != nil {
		return ImportSummary{}, err
	}
	var header struct {
		Version string `json:"version"`
	}
	if err := json.Unmarshal(decoded, &header); err != nil {
		return ImportSummary{}, ErrUnreadableFile
	}
	if header.Version == "1.0" {
		return ImportSummary{}, ErrFileWithoutCredentials
	}
	var contents fileContents
	if err := json.Unmarshal(decoded, &contents); err != nil || contents.Version != fileVersion {
		return ImportSummary{}, ErrUnknownFileVersion
	}
	schemas, err := s.matchTables(contents.Tables)
	if err != nil {
		return ImportSummary{}, err
	}

	var summary ImportSummary
	err = s.db.Transaction(func(tx *gorm.DB) error {
		summary, err = s.replaceData(tx.Session(&gorm.Session{SkipHooks: true, AllowGlobalUpdate: true}), schemas, contents.Tables)
		return err
	})
	return summary, err
}

func (s *Service) matchTables(tables map[string][]row) ([]*schema.Schema, error) {
	schemas := make([]*schema.Schema, len(carriedTables))
	for i, t := range carriedTables {
		sch, err := parseSchema(s.db, t.model)
		if err != nil {
			return nil, err
		}
		rows, ok := tables[sch.Table]
		if !ok {
			return nil, ErrUnknownFileVersion
		}
		for _, stored := range rows {
			for column := range stored {
				if _, known := sch.FieldsByDBName[column]; !known {
					return nil, ErrUnknownFileVersion
				}
			}
		}
		schemas[i] = sch
	}
	if len(tables) != len(carriedTables) {
		return nil, ErrUnknownFileVersion
	}
	return schemas, nil
}

func (s *Service) replaceData(tx *gorm.DB, schemas []*schema.Schema, tables map[string][]row) (ImportSummary, error) {
	for _, model := range clearedModels {
		if err := tx.Unscoped().Delete(model).Error; err != nil {
			return ImportSummary{}, fmt.Errorf("failed to clear old records: %w", err)
		}
	}
	for i := len(carriedTables) - 1; i >= 0; i-- {
		if err := tx.Unscoped().Delete(carriedTables[i].model).Error; err != nil {
			return ImportSummary{}, fmt.Errorf("failed to clear %s: %w", schemas[i].Table, err)
		}
	}

	imported := make(map[string]int, len(carriedTables))
	for i, t := range carriedTables {
		name := schemas[i].Table
		var err error
		if imported[name], err = t.write(tx, schemas[i], tables[name], s.crypto.Encrypt); err != nil {
			return ImportSummary{}, fmt.Errorf("failed to import %s: %w", name, err)
		}
	}

	var admins int64
	if err := tx.Model(&user.User{}).
		Joins("JOIN user_roles ON user_roles.user_id = users.id").
		Joins("JOIN roles ON roles.id = user_roles.role_id AND roles.deleted_at IS NULL").
		Where("roles.is_admin = ? AND users.password <> ''", true).
		Count(&admins).Error; err != nil {
		return ImportSummary{}, fmt.Errorf("failed to check for an administrator: %w", err)
	}
	if admins == 0 {
		return ImportSummary{}, ErrNoAdministrator
	}
	if err := s.signIns.EndAllSignIns(tx); err != nil {
		return ImportSummary{}, err
	}

	return ImportSummary{
		UsersImported:                    imported["users"],
		RolesImported:                    imported["roles"],
		PermissionsImported:              imported["permissions"],
		TOTPSecretsImported:              imported["totp_secrets"],
		ServersImported:                  imported["servers"],
		RegistryCredentialsImported:      imported["server_registry_credentials"],
		S3BucketsImported:                imported["s3_buckets"],
		APIKeysImported:                  imported["api_keys"],
		MonitoringTokensImported:         imported["monitoring_tokens"],
		NotificationDestinationsImported: imported["notification_destinations"],
		ScheduledJobsImported:            imported["scheduled_jobs"],
	}, nil
}
