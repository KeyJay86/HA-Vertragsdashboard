# Verträge-Dashboard für Home Assistant

Version 1.3.0 · getestet mit Home Assistant 2026.2 · benötigt mindestens 2024.7

Ein Dashboard im Art-Deco-Stil (Schwarz und Gold) für alle laufenden Verträge: Versicherungen, Energie, Telefon & Internet, Hobbys & Sport, Streaming & Abos und Sonstiges. Mit Laufzeiten, Kündigungsfristen, Kosten pro Monat und Jahr und der Angabe, wer bezahlt.

Alle Vertragsdaten bleiben lokal in Home Assistant (`/config/.storage/vertraege.data`). Dieses Repository enthält nur den Programmcode, keine Daten.

![Übersicht](https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/overview.png)

| Versicherungen | Telefon & Internet |
|---|---|
| ![Versicherungen](https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/vers.png) | ![Telefon & Internet](https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/tel.png) |
| **Energie** | **Vertragsdetails** |
| ![Energie](https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/energie.png) | ![Details](https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/detail.png) |

<p align="center"><img src="https://raw.githubusercontent.com/KeyJay86/HA-Vertragsdashboard/main/images/mobile.png" alt="Ansicht auf dem Handy" width="300"></p>

*Screenshots mit Beispieldaten.*

| Datei / Ordner | Zweck |
|---|---|
| `custom_components/vertraege/` | Die Integration: speichert die Verträge, stellt Sensoren und die Dashboard-Karte bereit |
| `dashboard.yaml` | Die Dashboard-Konfiguration zum Einfügen |
| `optional/art_deco_theme.yaml` | Optionales Theme für ganz Home Assistant (siehe Abschnitt 6) |

## 1. Installation über HACS

Voraussetzung: [HACS](https://hacs.xyz/docs/use/) ist in Home Assistant installiert.

1. HACS öffnen und oben in der Suche „Verträge“ eingeben.
2. **Verträge (Art Deco)** öffnen → **Herunterladen**.

**Falls die Integration in der Suche nicht erscheint** (zum Beispiel bei einer älteren HACS-Version), kannst du das Repository von Hand hinzufügen:

1. HACS öffnen → oben rechts ⋮ → **Benutzerdefinierte Repositories**.
2. Repository: `https://github.com/KeyJay86/HA-Vertragsdashboard`, Typ: **Integration** → **Hinzufügen**.
3. In HACS nach „Verträge“ suchen → **Herunterladen**.

## 2. Home Assistant neu starten

Einstellungen → System → oben rechts Ein/Aus-Symbol → **Home Assistant neu starten**.

## 3. Integration hinzufügen

Einstellungen → Geräte & Dienste → **Integration hinzufügen** → nach „Verträge“ suchen → **Absenden**.
Danach einmal den Browser neu laden (Strg + F5), damit die Karte geladen wird.

## 4. Dashboard anlegen

1. Einstellungen → Dashboards → **Dashboard hinzufügen** → „Neues Dashboard von Grund auf“.
2. Titel `Verträge`, Symbol z. B. `mdi:file-document-multiple-outline` → **Erstellen**.
3. Das neue Dashboard in der Seitenleiste öffnen → Stift (Bearbeiten) → ⋮ → **Raw-Konfigurationseditor**.
4. Den Inhalt von `dashboard.yaml` komplett einfügen → **Speichern** → Bearbeiten beenden.

## 5. Personen

Die Auswahl „Bezahlt von“ nimmt automatisch alle Personen aus Einstellungen → Personen, dazu die Option „Gemeinsam“.

## 6. Optional: Art-Deco-Theme für ganz Home Assistant

Das Dashboard bringt sein Art-Deco-Design selbst mit. Wenn du möchtest, dass auch der Rest von Home Assistant schwarz-gold aussieht (Seitenleiste, Kopfzeile, Einstellungen und alle anderen Dashboards), kannst du zusätzlich das mitgelieferte Theme einrichten. HACS installiert es nicht automatisch, das geht einmalig von Hand:

1. Lege in Home Assistant den Ordner `/config/themes/` an, falls es ihn noch nicht gibt (zum Beispiel mit dem Add-on **Studio Code Server** oder **Samba share**).
2. Kopiere [`optional/art_deco_theme.yaml`](optional/art_deco_theme.yaml) aus diesem Repository in diesen Ordner.
3. Trage in `/config/configuration.yaml` Folgendes ein. Steht dort schon ein Abschnitt `frontend:`, ergänze nur die Zeile `themes:`.
   ```yaml
   frontend:
     themes: !include_dir_merge_named themes
   ```
4. Home Assistant neu starten.
5. Unten links auf deinen Namen (Profil) klicken und bei **Design** das Theme **Art Deco** wählen.

Das Theme schaltet Home Assistant automatisch auf den dunklen Modus. Es gilt pro Benutzer und Gerät. Soll es für alle Benutzer gelten, kannst du es mit der Aktion `frontend.set_theme` (Entwicklerwerkzeuge → Aktionen, `name: Art Deco`) als Standard setzen.

**Eigene Farben:** In der Datei `art_deco_theme.yaml` kannst du die Farbwerte anpassen, zum Beispiel `primary-color` für das Gold oder `primary-background-color` für den Hintergrund. Danach in den Entwicklerwerkzeugen → Aktionen `frontend.reload_themes` ausführen, ein Neustart ist nicht nötig.

## Neu in Version 1.3.0

- **Neuer Reiter „Streaming & Abos“** für Streaming-Dienste, Mitgliedschaften und andere Abos.
- **Bereits gekündigt:** In jedem Vertrag gibt es den Haken „Vertrag ist bereits gekündigt“ mit dem Datum, zu dem er ausläuft. Vorgeschlagen wird das nächstmögliche Vertragsende, es lässt sich ändern. Statt „Kündbar bis …“ steht dann „Bereits gekündigt, läuft aus zum …“, und der Vertrag zählt nicht mehr bei der nächsten Kündigungsfrist. Ist das Datum vorbei, fällt er aus den Gesamtkosten heraus.

## Neu in Version 1.2.1

- **Theme:** Basiert jetzt auf dem dunklen Standard-Design von Home Assistant. Eingabefelder, Auswahllisten und Dialoge sind dunkel und gut lesbar. Wer das Theme schon nutzt, ersetzt die Datei `art_deco_theme.yaml` durch die neue und führt `frontend.reload_themes` aus.
- **Kacheln:** Lange Hinweise zur Kündigungsfrist brechen sauber um, statt die Kachel zu verschieben, vor allem auf dem Handy.
- **Übersicht:** Die Hinweise in der Fristenliste stehen auf dem Handy unter dem Vertrag, die Kosten pro Person sind mittig angeordnet.
- „Monatlich kündbar, Frist keine“ heißt jetzt „Jederzeit kündbar“.

## Neu in Version 1.2.0

- **Kundennummer** als eigenes Feld neben der Vertragsnummer.
- Neuer Bereich **Sonstiges** für alles, was in keine andere Kategorie passt.
- **Menü für schmale Bildschirme:** Auf Tablet und Handy werden die Bereiche kompakter bzw. nur als Symbole angezeigt, alle bleiben sichtbar.

## Neu in Version 1.1.0

- **Vertragsart:** 1-Jahres-Vertrag, 2-Jahres-Vertrag, ohne Mindestlaufzeit, Kalenderjahr oder sonstige Laufzeit. Das Ende der Mindestlaufzeit wird aus „Abgeschlossen am“ berechnet.
- **Versicherungen:** Haken für mitversicherte Ehepartner/in, Lebenspartner/in und Kinder, auf der Kachel sichtbar.
- **Energie:** Arbeitspreis in ct/kWh und Grundpreis pro Monat, auf der Kachel sichtbar.
- **Telefon & Internet:** Download, Upload und Datenvolumen, auf der Kachel sichtbar.
- Bestehende Verträge bleiben erhalten und erscheinen als „Sonstige Laufzeit“. Die neuen Angaben kannst du über „Bearbeiten“ ergänzen.

## Bedienung

- Mit dem runden **+** unten rechts legst du einen Vertrag an.
- Ein Klick auf einen Vertrag öffnet die Details, dort kannst du ihn bearbeiten oder löschen (Löschen fragt einmal nach).
- Oben filterst du nach Person, die Summen passen sich an.
- Unten: **Daten exportieren** speichert alle Verträge als JSON-Datei. **Daten importieren** (nur für Administratoren) ersetzt alle Verträge durch eine solche Datei.

## Sensoren für Automationen

| Sensor | Inhalt |
|---|---|
| `sensor.vertraege_kosten_monat` | Gesamtkosten pro Monat, Attribute pro Person und Bereich |
| `sensor.vertraege_kosten_jahr` | Gesamtkosten pro Jahr |
| `sensor.vertraege_anzahl` | Anzahl der Verträge |
| `sensor.vertraege_naechste_frist` | Datum der nächsten Kündigungsfrist, Attribute `vertrag`, `anbieter`, `tage` |

Beispiel für eine Erinnerung 30 Tage vor der nächsten Frist (Automation in YAML):

```yaml
alias: Vertrag kündigen – Erinnerung
triggers:
  - trigger: time
    at: "09:00:00"
conditions:
  - condition: template
    value_template: "{{ state_attr('sensor.vertraege_naechste_frist', 'tage') == 30 }}"
actions:
  - action: notify.notify
    data:
      message: >
        In 30 Tagen endet die Kündigungsfrist für
        {{ state_attr('sensor.vertraege_naechste_frist', 'vertrag') }}.
```

## Datensicherung

Die Verträge liegen in `/config/.storage/vertraege.data` und sind damit in jedem normalen Home-Assistant-Backup enthalten.
Zusätzlich kannst du jederzeit über **Daten exportieren** eine eigene Sicherung speichern.

## Update

HACS zeigt neue Versionen unter Einstellungen → Updates an. **Aktualisieren** klicken, Home Assistant neu starten und den Browser mit Strg + F5 neu laden. Die Daten bleiben erhalten.

## Entfernen

Integration unter Geräte & Dienste löschen, Dashboard löschen, in HACS **Entfernen** wählen, neu starten.
Die Datei `/config/.storage/vertraege.data` bleibt bestehen, bis du sie selbst löschst.

## Sicherheit und Datenschutz

- Alles läuft lokal. Schriften und Symbole sind im Paket enthalten, es werden keine externen Server aufgerufen.
- Lesen und Bearbeiten ist für alle angemeldeten Home-Assistant-Benutzer möglich, der Import nur für Administratoren.
- Alle Eingaben werden auf dem Server geprüft (Felder, Längen, Datumsformat, Beträge); Texte werden in der Karte maskiert ausgegeben.

## Lizenzen

Code: MIT-Lizenz (siehe `LICENSE`). Nutzung, Änderung und Weitergabe sind frei, der Copyright-Hinweis muss erhalten bleiben. Keine Gewährleistung.

Schriften Federo und Raleway: SIL Open Font License 1.1 (Lizenztexte in `www/fonts/`).
