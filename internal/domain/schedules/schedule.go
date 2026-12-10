package schedules

import (
	"errors"
	"fmt"
	"strings"
	"time"
	_ "time/tzdata"

	"github.com/adhocore/gronx"
)

var (
	ErrInvalidCron      = errors.New("cron expression must have five fields: minute, hour, day of month, month and day of week")
	ErrCronNeverRuns    = errors.New("cron expression never matches a date")
	ErrInvalidTimezone  = errors.New("timezone must be an IANA name such as Europe/London")
	ErrInvalidWindowEnd = errors.New("window end must be a time in HH:MM format")
)

type schedule struct {
	expression string
	location   *time.Location
	windowEnd  *clockTime
}

type clockTime struct {
	hour   int
	minute int
}

func newSchedule(expression, timezone, windowEnd string, now time.Time) (schedule, error) {
	if len(strings.Fields(expression)) != 5 || !gronx.IsValid(expression) {
		return schedule{}, ErrInvalidCron
	}
	if timezone == "" || timezone == "Local" {
		return schedule{}, ErrInvalidTimezone
	}
	location, err := time.LoadLocation(timezone)
	if err != nil {
		return schedule{}, ErrInvalidTimezone
	}
	s := schedule{expression: expression, location: location}
	if windowEnd != "" {
		parsed, err := time.Parse("15:04", windowEnd)
		if err != nil {
			return schedule{}, ErrInvalidWindowEnd
		}
		s.windowEnd = &clockTime{hour: parsed.Hour(), minute: parsed.Minute()}
	}
	if _, err := s.nextAfter(now); err != nil {
		return schedule{}, err
	}
	return s, nil
}

func (s schedule) nextAfter(after time.Time) (time.Time, error) {
	next, err := gronx.NextTickAfter(s.expression, after.In(s.location), false)
	if err != nil {
		return time.Time{}, fmt.Errorf("%w: %s", ErrCronNeverRuns, s.expression)
	}
	return next.UTC(), nil
}

func (s schedule) runsFrom(first time.Time, count int) []time.Time {
	runs := []time.Time{first}
	for len(runs) < count {
		next, err := s.nextAfter(runs[len(runs)-1])
		if err != nil {
			break
		}
		runs = append(runs, next)
	}
	return runs
}

func (s schedule) windowEndFor(scheduledFor time.Time) (time.Time, bool) {
	if s.windowEnd == nil {
		return time.Time{}, false
	}
	local := scheduledFor.In(s.location)
	end := time.Date(local.Year(), local.Month(), local.Day(), s.windowEnd.hour, s.windowEnd.minute, 0, 0, s.location)
	if !end.After(local) {
		end = time.Date(local.Year(), local.Month(), local.Day()+1, s.windowEnd.hour, s.windowEnd.minute, 0, 0, s.location)
	}
	return end.UTC(), true
}
