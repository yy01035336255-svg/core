package main

import (
	"fmt"

	"fyne.io/fyne/v2/app"
	"fyne.io/fyne/v2/container"
	"fyne.io/fyne/v2/widget"
)

// تطبيق Go أصلي (fyne) — بيتحول لـAPK عن طريق fyne package -os android.
func main() {
	a := app.New()
	w := a.NewWindow("Go App")

	out := widget.NewLabel("اضغط الزرار")
	btn := widget.NewButton("اضغط", func() {
		out.SetText(fmt.Sprintf("رد من Go — ١ + ١ = %d", 1+1))
	})

	w.SetContent(container.NewVBox(widget.NewLabel("تطبيق Go أصلي"), btn, out))
	w.ShowAndRun()
}
