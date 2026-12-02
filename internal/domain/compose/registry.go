package compose

import "strings"

func NormalizeRegistryURL(registryURL string) string {
	registryURL = strings.ToLower(strings.TrimSpace(registryURL))
	registryURL = strings.TrimPrefix(registryURL, "https://")
	registryURL = strings.TrimPrefix(registryURL, "http://")

	return strings.TrimSuffix(registryURL, "/")
}
