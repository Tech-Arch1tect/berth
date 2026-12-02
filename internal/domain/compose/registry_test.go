package compose

import "testing"

func TestNormalizeRegistryURL(t *testing.T) {
	tests := []struct {
		input string
		want  string
	}{
		{"https://ghcr.io", "ghcr.io"},
		{"http://ghcr.io", "ghcr.io"},
		{"https://ghcr.io/", "ghcr.io"},
		{"GHCR.IO", "ghcr.io"},
		{"https://Registry.Example.COM/", "registry.example.com"},
		{"docker.io", "docker.io"},
		{"localhost:5000", "localhost:5000"},
		{"http://localhost:5000/", "localhost:5000"},
		{"HTTPS://GHCR.IO/", "ghcr.io"},
		{" Http://Registry.Example.com:5000 ", "registry.example.com:5000"},
		{"", ""},
	}

	for _, tt := range tests {
		got := NormalizeRegistryURL(tt.input)
		if got != tt.want {
			t.Errorf("NormalizeRegistryURL(%q) = %q, want %q", tt.input, got, tt.want)
		}
	}
}
