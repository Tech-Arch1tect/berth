package server

import (
	"berth/internal/platform/db"

	"gorm.io/gorm"
)

type ServerRegistryCredential struct {
	db.BaseModel
	ServerID     uint   `json:"server_id" gorm:"not null;index:idx_server_registry_credential_scope,unique"`
	StackPattern string `json:"stack_pattern" gorm:"not null;default:'*';index:idx_server_registry_credential_scope,unique"`
	RegistryURL  string `json:"registry_url" gorm:"not null;index:idx_server_registry_credential_scope,unique"`
	ImagePattern string `json:"image_pattern" gorm:"not null;default:'';index:idx_server_registry_credential_scope,unique"`
	Username     string `json:"username" gorm:"not null"`
	Password     string `json:"-" gorm:"not null"`
	Server       Server `json:"server" gorm:"foreignKey:ServerID"`
}

func (ServerRegistryCredential) ReplacedIndexes() []string {
	return []string{"idx_server_stack_registry"}
}

func (s *ServerRegistryCredential) BeforeDelete(tx *gorm.DB) error {
	if s.DeletedAt.Time.IsZero() {
		return tx.Model(s).Update("stack_pattern", db.TombstoneValue(s.ID, s.StackPattern)).Error
	}
	return nil
}

func (ServerRegistryCredential) TableName() string {
	return "server_registry_credentials"
}
