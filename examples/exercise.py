"""Run as a script with record --from-tests."""

from pricing import shipping

if __name__ == "__main__":
    assert shipping(4999, False) == 795
    assert shipping(7500, member=False) == 0
    assert shipping(0, True) == 0
