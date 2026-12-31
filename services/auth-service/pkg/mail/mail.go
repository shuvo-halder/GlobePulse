package mail

import (
	"fmt"
	"net"
	"net/smtp"
	"strings"
)

func Send(host, port, user, pass, from, to, subject, body string) error {
	host = strings.TrimSpace(host)
	if host == "" {
		return fmt.Errorf("smtp is not configured")
	}
	if port == "" {
		port = "587"
	}
	if from == "" {
		from = user
	}
	msg := []byte("From: " + from + "\r\nTo: " + to + "\r\nSubject: " + subject + "\r\n\r\n" + body)
	var auth smtp.Auth
	if user != "" {
		auth = smtp.PlainAuth("", user, pass, host)
	}
	return smtp.SendMail(net.JoinHostPort(host, port), auth, from, []string{to}, msg)
}
