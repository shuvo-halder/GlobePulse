package service

import "testing"

func TestRecoveryCodeHash(t *testing.T) {
	code, err := newRecoveryCode()
	if err != nil {
		t.Fatal(err)
	}
	if len(code) != 32 {
		t.Fatalf("code length %d", len(code))
	}
	if recoveryHash(code) == recoveryHash(code+"x") {
		t.Fatal("hash did not change")
	}
	if recoveryHash(code) != recoveryHash(code) {
		t.Fatal("hash was not stable")
	}
}
