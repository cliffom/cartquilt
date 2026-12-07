//go:build release

package web

import (
	"embed"
	"io/fs"
)

// Vite copies web/static into dist. Name the required outputs so a partial
// build fails at compile time with the path of the missing resource.
//
//go:embed dist dist/index.html dist/bundles/*.js dist/bundles/*.css dist/cartquilt-32.png dist/cartquilt-64.png
//go:embed dist/starter/floor.png dist/starter/wall.png dist/starter/rug.png dist/starter/doorway.png dist/starter/courier.png
var distribution embed.FS

func Files() (fs.FS, error) {
	return fs.Sub(distribution, "dist")
}
