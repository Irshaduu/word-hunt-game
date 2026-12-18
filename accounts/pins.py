"""The PIN of an account: 4 letters or numbers. A new player chooses one on the home page, and a guest on their profile."""

LENGTH = 4


def problem_with(pin):
    """Why `pin` can't be a new PIN, or None if it can. Signing in doesn't ask this: some older PINs are shorter."""
    if len(pin) != LENGTH:
        return f'A PIN needs {LENGTH} letters or numbers'
    return None
