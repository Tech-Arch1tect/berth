package notifications

import "time"

const (
	KindEmail   = "email"
	KindWebhook = "webhook"
)

type Destination struct {
	ID              uint      `gorm:"primarykey"`
	CreatedAt       time.Time `gorm:"not null"`
	UpdatedAt       time.Time `gorm:"not null"`
	Name            string    `gorm:"not null;uniqueIndex"`
	Kind            string    `gorm:"not null"`
	EmailAddresses  []string  `gorm:"serializer:json;type:text"`
	WebhookURL      string    `gorm:"type:text;not null;default:''"`
	CreatedByUserID uint      `gorm:"not null"`
}

func (Destination) TableName() string {
	return "notification_destinations"
}
