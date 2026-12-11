package monitoring

import "time"

type Token struct {
	ID              uint      `gorm:"primarykey"`
	CreatedAt       time.Time `gorm:"not null"`
	Name            string    `gorm:"not null"`
	TokenPrefix     string    `gorm:"not null;size:20"`
	TokenHash       string    `gorm:"not null;uniqueIndex"`
	LastUsedAt      *time.Time
	CreatedByUserID uint `gorm:"not null"`
}

func (Token) TableName() string {
	return "monitoring_tokens"
}
