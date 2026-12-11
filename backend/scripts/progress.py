"""One-line progress bar for the data scripts (stdlib only). Writes to stderr, so printed results stay clean."""

import sys


class Progress:
    def __init__(self, total: int, width: int = 30) -> None:
        self.total, self.done, self.width = total, 0, width

    def step(self, label: str = "", n: int = 1) -> None:
        self.done = min(self.total, self.done + n)
        self._draw(label)

    def finish(self, label: str = "Done") -> None:
        """Always ends at 100% on its own line, even if the planned total was off."""
        self.done = self.total
        self._draw(label)
        sys.stderr.write("\n")
        sys.stderr.flush()

    def _draw(self, label: str) -> None:
        filled = self.width * self.done // self.total
        bar = "█" * filled + "░" * (self.width - filled)
        percent = 100 * self.done // self.total
        sys.stderr.write(f"\r{bar} {percent:3d}%  {label[:45]:<45}")
        sys.stderr.flush()
