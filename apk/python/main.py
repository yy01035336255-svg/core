# تطبيق أندرويد بلغة Python — Kivy
from kivy.app import App
from kivy.uix.boxlayout import BoxLayout
from kivy.uix.label import Label
from kivy.uix.button import Button
from kivy.utils import get_color_from_hex


class Root(BoxLayout):
    def __init__(self, **kwargs):
        super().__init__(orientation="vertical", padding=28, spacing=18, **kwargs)
        self.count = 0
        self.title = Label(text="تطبيق بايثون شغال", font_size="22sp", halign="center",
                           color=get_color_from_hex("#FFFFFF"))
        self.counter = Label(text="الضغطات: 0", font_size="18sp", halign="center",
                             color=get_color_from_hex("#A7F3D0"))
        self.button = Button(text="اضغط هنا", font_size="18sp", size_hint=(1, None), height=56,
                             background_color=get_color_from_hex("#0F766E"))
        self.button.bind(on_release=self.tap)
        self.add_widget(self.title)
        self.add_widget(self.counter)
        self.add_widget(self.button)

    def tap(self, *_):
        self.count += 1
        self.counter.text = "الضغطات: " + str(self.count)


class YoussefApp(App):
    def build(self):
        self.title = "تطبيق بايثون"
        return Root()


if __name__ == "__main__":
    YoussefApp().run()
