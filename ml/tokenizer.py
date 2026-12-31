"""ترميز على مستوى الحرف: بسيط، صغير، ومناسب للتجارب السريعة."""
import json


class CharTokenizer:
    unk = "<unk>"

    def __init__(self, chars):
        self.itos = [self.unk] + list(chars)
        self.stoi = {c: i for i, c in enumerate(self.itos)}

    @classmethod
    def from_text(cls, text):
        return cls(sorted(set(text)))

    def encode(self, text):
        unk = self.stoi[self.unk]
        return [self.stoi.get(c, unk) for c in text]

    def decode(self, ids):
        return "".join(self.itos[i] for i in ids if 0 <= i < len(self.itos))

    def __len__(self):
        return len(self.itos)

    def save(self, path):
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"itos": self.itos}, f, ensure_ascii=False)

    @classmethod
    def load(cls, path):
        with open(path, encoding="utf-8") as f:
            return cls(json.load(f)["itos"][1:])
