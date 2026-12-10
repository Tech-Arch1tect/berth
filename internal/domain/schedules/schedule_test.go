package schedules

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func londonTime(t *testing.T, value string) time.Time {
	t.Helper()
	london, err := time.LoadLocation("Europe/London")
	require.NoError(t, err)
	parsed, err := time.ParseInLocation("2006-01-02 15:04:05", value, london)
	require.NoError(t, err)
	return parsed
}

func utcTime(t *testing.T, value string) time.Time {
	t.Helper()
	parsed, err := time.Parse("2006-01-02 15:04", value)
	require.NoError(t, err)
	return parsed
}

func TestNewScheduleRejectsUnusableSettings(t *testing.T) {
	now := utcTime(t, "2026-12-10 12:00")
	cases := []struct {
		name, expression, timezone, windowEnd string
		want                                  error
	}{
		{"four fields", "0 3 * *", "Europe/London", "", ErrInvalidCron},
		{"seconds field", "0 0 3 * * *", "Europe/London", "", ErrInvalidCron},
		{"macro", "@daily", "Europe/London", "", ErrInvalidCron},
		{"garbage", "every night", "Europe/London", "", ErrInvalidCron},
		{"out of range minute", "61 3 * * *", "Europe/London", "", ErrInvalidCron},
		{"never matches", "0 0 31 2 *", "Europe/London", "", ErrCronNeverRuns},
		{"empty timezone", "0 3 * * *", "", "", ErrInvalidTimezone},
		{"host timezone", "0 3 * * *", "Local", "", ErrInvalidTimezone},
		{"unknown timezone", "0 3 * * *", "Mars/Olympus", "", ErrInvalidTimezone},
		{"window hour out of range", "0 3 * * *", "Europe/London", "25:00", ErrInvalidWindowEnd},
		{"window not a clock time", "0 3 * * *", "Europe/London", "5am", ErrInvalidWindowEnd},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := newSchedule(tc.expression, tc.timezone, tc.windowEnd, now)
			assert.ErrorIs(t, err, tc.want)
		})
	}
}

func TestNextRunFollowsLocalWallClock(t *testing.T) {
	cases := []struct {
		name, expression, after string
		want                    []string
	}{
		{
			name:       "summer time shifts the UTC instant",
			expression: "0 3 * * *",
			after:      "2026-03-28 12:00:00",
			want:       []string{"2026-03-29 02:00", "2026-03-30 02:00"},
		},
		{
			name:       "a local time skipped by the clocks going forward does not run that day",
			expression: "30 1 * * 0",
			after:      "2026-03-22 12:00:00",
			want:       []string{"2026-04-05 00:30", "2026-04-12 00:30"},
		},
		{
			name:       "a local time repeated by the clocks going back runs once",
			expression: "30 1 * * *",
			after:      "2026-10-24 12:00:00",
			want:       []string{"2026-10-25 01:30", "2026-10-26 01:30"},
		},
		{
			name:       "seconds past the minute do not shift the next run",
			expression: "*/5 * * * *",
			after:      "2026-12-10 12:03:27",
			want:       []string{"2026-12-10 12:05", "2026-12-10 12:10"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			after := londonTime(t, tc.after)
			s, err := newSchedule(tc.expression, "Europe/London", "", after)
			require.NoError(t, err)
			for _, want := range tc.want {
				next, err := s.nextAfter(after)
				require.NoError(t, err)
				assert.Equal(t, utcTime(t, want), next)
				after = next
			}
		})
	}
}

func TestWindowEndIsTheFirstMatchingTimeAfterTheScheduledStart(t *testing.T) {
	cases := []struct {
		name, windowEnd, scheduledFor, want string
	}{
		{"same night", "05:00", "2026-12-10 03:00:00", "2026-12-10 05:00"},
		{"across midnight", "05:00", "2026-12-10 23:00:00", "2026-12-11 05:00"},
		{"equal to the start means a full day", "03:00", "2026-12-10 03:00:00", "2026-12-11 03:00"},
		{"in summer time", "05:00", "2026-07-10 03:00:00", "2026-07-10 04:00"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			scheduledFor := londonTime(t, tc.scheduledFor)
			s, err := newSchedule("0 3 * * *", "Europe/London", tc.windowEnd, scheduledFor)
			require.NoError(t, err)
			end, ok := s.windowEndFor(scheduledFor)
			require.True(t, ok)
			assert.Equal(t, utcTime(t, tc.want), end)
		})
	}

	s, err := newSchedule("0 3 * * *", "Europe/London", "", time.Now())
	require.NoError(t, err)
	_, ok := s.windowEndFor(time.Now())
	assert.False(t, ok)
}
