UUID := inverted-cursor@musou1500.github.io
ZIP := $(UUID).shell-extension.zip
INSTALL_DIR := $(HOME)/.local/share/gnome-shell/extensions/$(UUID)

.PHONY: schemas pack install uninstall clean

schemas:
	glib-compile-schemas schemas/

pack: schemas
	rm -f $(ZIP)
	zip -r $(ZIP) metadata.json extension.js shake.js prefs.js \
		schemas/org.gnome.shell.extensions.inverted-cursor.gschema.xml \
		schemas/gschemas.compiled

install: pack
	gnome-extensions install --force $(ZIP)

uninstall:
	rm -rf $(INSTALL_DIR)

clean:
	rm -f $(ZIP) schemas/gschemas.compiled
