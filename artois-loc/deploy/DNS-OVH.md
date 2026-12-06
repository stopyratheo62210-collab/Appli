# Lignes à mettre dans OVH (artoisloc.fr > Zone DNS)

Pour chaque ligne : **Ajouter une entrée**, choisir le type, remplir **Sous-domaine** et **Cible**, valider.
Copie les valeurs en appuyant longuement dessus.

## 1. Le site (Vercel)

**A** (modifier la ligne existante sans sous-domaine qui pointe vers 51.91.236.255)
- Sous-domaine : *(vide)*
- Cible :
```
216.198.79.1
```

**CNAME** (supprimer d'abord les lignes « www » existantes)
- Sous-domaine : `www`
- Cible :
```
cname.vercel-dns.com.
```

Supprimer aussi une éventuelle ligne **AAAA** sans sous-domaine.

## 2. Les e-mails (Resend)

**TXT** (DKIM)
- Sous-domaine :
```
resend._domainkey
```
- Valeur :
```
p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDG8QEYDK24oZt4MnjcaW4HJVTw77xB6qs+fkJDGqxxl710I5xTzXSeNb/mlSZkEA3c16wjEF2J3ws8ThiK3iK95UgfQ5H0+gcsWOAXdYBuGO/QSnwet7HOOpIUizALbM2hTUA1IjQmoYGoHO72wIqy9FIdLEkofocMbjyHEphZyQIDAQAB
```

**MX**
- Sous-domaine : `send`
- Priorité : `10`
- Cible :
```
feedback-smtp.eu-west-1.amazonses.com.
```

**TXT** (SPF)
- Sous-domaine : `send`
- Valeur :
```
v=spf1 include:amazonses.com ~all
```

**CNAME**
- Sous-domaine : `rsend`
- Cible :
```
send.forge.rmta.net.
```

Ne touche pas aux autres lignes (MX sans sous-domaine, NS, etc.).
