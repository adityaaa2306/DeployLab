// Run inside a temporary checkout of ShareLocal to exercise its actual Go packages.
package main

import (
	"context"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"github.com/adityaaa2306/ShareLocal/internal/tunnel"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"time"
)

func check(err error) {
	if err != nil {
		panic(err)
	}
}

type Response struct {
	Status int
	Bytes  int
	SHA256 string
}

func main() {
	path := os.Args[1]
	serve := func(addr string) *httptest.Server {
		s := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, path) }))
		if addr != "" {
			s.Listener.Close()
			var err error
			s.Listener, err = net.Listen("tcp", addr)
			check(err)
		}
		s.Start()
		return s
	}
	app := serve("")
	defer app.Close()
	origin := app.Listener.Addr().(*net.TCPAddr)
	relay := tunnel.NewRelay("example.test", "")
	edge := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host == r.Context().Value(http.LocalAddrContextKey).(net.Addr).String() || r.Host == r.TLS.ServerName {
			r.Host = "relay.example.test"
		}
		relay.ServeHTTP(w, r)
	}))
	defer edge.Close()
	roots := x509.NewCertPool()
	roots.AddCert(edge.Certificate())
	client := tunnel.Client{Relay: edge.Listener.Addr().String(), TLS: &tls.Config{RootCAs: roots}}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	links := make(chan string, 1)
	done := make(chan error, 1)
	go func() { done <- client.Share(ctx, origin.Port, func(link string) { links <- link }) }()
	var host string
	select {
	case l := <-links:
		host = strings.TrimPrefix(l, "https://")
	case err := <-done:
		panic(err)
	case <-time.After(10 * time.Second):
		panic("no tunnel")
	}
	visitor := edge.Client()
	visitor.Timeout = 12 * time.Second
	visit := func() Response {
		req, err := http.NewRequest("GET", edge.URL+"/", nil)
		check(err)
		req.Host = host
		res, err := visitor.Do(req)
		check(err)
		defer res.Body.Close()
		b, err := io.ReadAll(res.Body)
		check(err)
		return Response{res.StatusCode, len(b), fmt.Sprintf("%x", sha256.Sum256(b))}
	}
	before := visit()
	app.Close()
	outage := visit()
	restored := serve(origin.String())
	defer restored.Close()
	after := visit()
	cancel()
	select {
	case <-done:
	case <-time.After(5 * time.Second):
		panic("disconnect timeout")
	}
	check(json.NewEncoder(os.Stdout).Encode([]Response{before, outage, after}))
}
